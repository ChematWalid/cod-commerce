import { type BusinessId, type Snowflake, type StoreId, toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Asset, TransactionalConnection } from '@vendure/core';
import { MoreThan, type ObjectLiteral, type ObjectType, type Repository, type SelectQueryBuilder } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import type { Business } from '../domain/business';
import {
  BusinessStoreDirectory,
  type BusinessSummary,
  MAX_BUSINESS_PAGE_SIZE,
  type StoreDeliveryLink,
} from '../domain/ports/business-store-directory.port';
import type { HostStoreLookupPort, HostStoreRow } from '../domain/ports/host-store-lookup.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { BusinessOwnerPatch, BusinessPatch, PlatformStorePort } from '../domain/ports/platform-store.port';
import type { Store, StoreAccess } from '../domain/store';
import { BusinessOrderSequenceEntity } from './business-order-sequence.entity';
import { BusinessEntity } from './business.entity';
import { CustomDomainEntity } from './custom-domain.entity';
import { toRequestContext } from './operation-context.adapter';
import { StoreEntity } from './store.entity';
import { translateSubdomainConflict } from './subdomain-conflict';
import { toStore } from './tenant-stores.adapter';

function toBusiness(row: BusinessEntity): Business {
  return {
    id: toSnowflake(row.id),
    name: row.name,
    logoAssetId: row.logoAssetId,
    onboardingState: row.onboardingState,
    ownerAdministratorId: row.ownerAdministratorId,
    sellerId: row.sellerId,
    ownerRoleId: row.ownerRoleId,
    planId: row.planId === null ? null : toSnowflake(row.planId),
    status: row.status,
    createdAt: row.createdAt,
  };
}

/**
 * Unscoped reads and writes of `business` and `store` (A7). Provisioning runs before any tenant context exists,
 * so these cannot go through `TenantRepository`; this file alone is on the lint allow-list for that reason.
 */
@Injectable()
export class PlatformStoreLookup extends BusinessStoreDirectory implements PlatformStorePort, HostStoreLookupPort {
  constructor(private readonly connection: TransactionalConnection) {
    super();
  }

  async saveBusiness(ctx: OperationContext, business: Business): Promise<void> {
    await this.repository(ctx, BusinessEntity).insert({ ...business } as QueryDeepPartialEntity<BusinessEntity>);
  }

  async findBusiness(ctx: OperationContext, id: Snowflake): Promise<Business | undefined> {
    const row = await this.repository(ctx, BusinessEntity).findOne({ where: { id } });
    return row === null ? undefined : toBusiness(row);
  }

  async updateBusinessOwner(ctx: OperationContext, id: Snowflake, patch: BusinessOwnerPatch): Promise<void> {
    await this.repository(ctx, BusinessEntity).update({ id }, patch);
  }

  async updateBusiness(ctx: OperationContext, id: Snowflake, patch: BusinessPatch): Promise<void> {
    await this.repository(ctx, BusinessEntity).update({ id }, patch);
  }

  async lockBusiness(ctx: OperationContext, id: Snowflake): Promise<void> {
    await this.repository(ctx, BusinessEntity).findOne({
      where: { id },
      select: { id: true },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async createOrderSequence(ctx: OperationContext, businessId: Snowflake): Promise<void> {
    await this.repository(ctx, BusinessOrderSequenceEntity).insert({ businessId });
  }

  async saveStore(ctx: OperationContext, store: Store): Promise<void> {
    await translateSubdomainConflict(this.repository(ctx, StoreEntity).insert({ ...store }));
  }

  async findStore(ctx: OperationContext, id: StoreId): Promise<Store | undefined> {
    const row = await this.repository(ctx, StoreEntity).findOne({ where: { id } });
    return row === null ? undefined : toStore(row);
  }

  /**
   * The store whose Vendure channel is `channelId`, whatever its status: a Vendure-native order transition names only
   * the channel, so the order hooks resolve the business from it (D4109).
   */
  async findStoreByChannel(ctx: OperationContext, channelId: string): Promise<Store | undefined> {
    const row = await this.repository(ctx, StoreEntity)
      .createQueryBuilder('store')
      .where('store.channelId = :channelId', { channelId })
      .getOne();
    return row === null ? undefined : toStore(row);
  }

  async activeStoreLinks(
    ctx: OperationContext,
    afterId: StoreId | undefined,
    limit: number,
  ): Promise<readonly StoreDeliveryLink[]> {
    const rows = await this.repository(ctx, StoreEntity).find({
      where: { status: 'active', ...(afterId === undefined ? {} : { id: MoreThan(afterId) }) },
      select: { id: true, businessId: true, defaultDeliveryFeeGroupId: true },
      order: { id: 'ASC' },
      take: Math.min(Math.max(Math.trunc(limit), 1), MAX_BUSINESS_PAGE_SIZE),
    });
    return rows.map((row) => ({
      businessId: toBusinessId(toSnowflake(row.businessId)),
      storeId: toStoreId(row.id),
      defaultDeliveryFeeGroupId:
        row.defaultDeliveryFeeGroupId === null ? null : toSnowflake(row.defaultDeliveryFeeGroupId),
    }));
  }

  async isSubdomainTaken(ctx: OperationContext, subdomain: string): Promise<boolean> {
    return this.repository(ctx, StoreEntity).existsBy({ subdomain });
  }

  /** Every store of the business, whatever its status: the resolver decides what counts. */
  async findStoreAccess(ctx: OperationContext, businessId: BusinessId): Promise<readonly StoreAccess[]> {
    const rows = await this.repository(ctx, StoreEntity).find({
      where: { businessId },
      select: { id: true, channelId: true, status: true },
    });
    return rows.map((row) => ({ id: toStoreId(row.id), channelId: row.channelId, status: row.status }));
  }

  storesOf(ctx: OperationContext, businessId: BusinessId): Promise<readonly StoreAccess[]> {
    return this.findStoreAccess(ctx, businessId);
  }

  async isActiveBusiness(ctx: OperationContext, businessId: BusinessId): Promise<boolean> {
    const business = await this.findBusiness(ctx, toSnowflake(businessId));
    return business?.status === 'active';
  }

  async ownerAdministratorOf(ctx: OperationContext, businessId: BusinessId): Promise<number | null> {
    const business = await this.findBusiness(ctx, toSnowflake(businessId));
    return business?.ownerAdministratorId ?? null;
  }

  async allBusinessIds(
    ctx: OperationContext,
    afterId: Snowflake | undefined,
    limit: number,
  ): Promise<readonly BusinessSummary[]> {
    const rows = await this.repository(ctx, BusinessEntity).find({
      where: afterId === undefined ? {} : { id: MoreThan(afterId) },
      select: { id: true, ownerRoleId: true, ownerAdministratorId: true },
      order: { id: 'ASC' },
      take: Math.min(Math.max(Math.trunc(limit), 1), MAX_BUSINESS_PAGE_SIZE),
    });
    return rows.map((row) => ({
      id: toBusinessId(toSnowflake(row.id)),
      ownerRoleId: row.ownerRoleId,
      ownerAdministratorId: row.ownerAdministratorId,
    }));
  }

  async findBySubdomain(subdomain: string): Promise<HostStoreRow | null> {
    const row = await this.servedStores()
      .andWhere('store.subdomain = :subdomain', { subdomain })
      .getRawOne<HostStoreRow>();
    return row ?? null;
  }

  /** A domain that is not verified yet serves nothing: anyone could have claimed it. */
  async findByCustomDomain(host: string): Promise<HostStoreRow | null> {
    const row = await this.servedStores()
      .innerJoin(CustomDomainEntity, 'domain', 'domain.storeId = store.id')
      .andWhere('domain.host = :host AND domain.verifiedAt IS NOT NULL', { host })
      .getRawOne<HostStoreRow>();
    return row ?? null;
  }

  async findById(id: Snowflake, within?: OperationContext): Promise<HostStoreRow | null> {
    const row = await this.servedStores(within).andWhere('store.id = :id', { id }).getRawOne<HostStoreRow>();
    return row ?? null;
  }

  async findCustomDomains(storeId: StoreId): Promise<readonly string[]> {
    const rows = await this.connection.rawConnection
      .getRepository(CustomDomainEntity)
      .find({ where: { storeId }, select: { host: true } });
    return rows.map((row) => row.host);
  }

  /** The columns of {@link HostStoreRow}, for stores that serve buyers: active, of an active business. */
  private servedStores(within?: OperationContext): SelectQueryBuilder<StoreEntity> {
    const stores =
      within === undefined
        ? this.connection.rawConnection.getRepository(StoreEntity)
        : this.repository(within, StoreEntity);
    return stores
      .createQueryBuilder('store')
      .innerJoin(BusinessEntity, 'business', 'business.id = store.businessId')
      .leftJoin(Asset, 'asset', 'asset.id = store.logoAssetId')
      .select('store.id', 'storeId')
      .addSelect('store.businessId', 'businessId')
      .addSelect('store.channelId', 'channelId')
      .addSelect('store.language', 'language')
      .addSelect('store.name', 'name')
      .addSelect('store.description', 'description')
      .addSelect('store.subdomain', 'subdomain')
      .addSelect('store.showAddressField', 'showAddressField')
      .addSelect('store.soldOutBehavior', 'soldOutBehavior')
      .addSelect('store.defaultCarrierId', 'defaultCarrierId')
      .addSelect('asset.preview', 'logo')
      .where('store.status = :storeStatus', { storeStatus: 'active' })
      .andWhere('business.status = :businessStatus', { businessStatus: 'active' });
  }

  private repository<T extends ObjectLiteral>(ctx: OperationContext, entity: ObjectType<T>): Repository<T> {
    return this.connection.getRepository(toRequestContext(ctx), entity);
  }
}
