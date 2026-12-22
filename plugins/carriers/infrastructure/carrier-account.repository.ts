import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import type { CarrierAccountPatch, CarrierAccountStore, NewCarrierAccount } from '../domain/ports/account-store.port';
import { CarrierAccountEntity } from './carrier-account.entity';

/** The business's `carrier_account` rows through `TenantRepository` (ADR 0002); a soft-deleted one is not found. */
@Injectable()
export class CarrierAccountRepository implements CarrierAccountStore {
  private readonly accounts: TenantRepository<CarrierAccountEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.accounts = repositories.for(CarrierAccountEntity);
  }

  newId(): string {
    return this.ids.next();
  }

  /** Adds an active account. */
  async insert(scope: TenantScope, account: NewCarrierAccount): Promise<void> {
    const now = new Date();
    await this.accounts.insert(scope, { ...account, storeId: null, status: 'active', createdAt: now, updatedAt: now });
  }

  async list(scope: TenantScope): Promise<CarrierAccountEntity[]> {
    return this.accounts.find(scope, { where: { deletedAt: IsNull() }, order: { id: 'ASC' } });
  }

  /** The business's account, or null when it has none by that id. */
  async find(scope: TenantScope, id: string): Promise<CarrierAccountEntity | null> {
    return isSnowflake(id) ? this.accounts.findOne(scope, { id, deletedAt: IsNull() }) : null;
  }

  async lock(scope: TenantScope, id: string): Promise<CarrierAccountEntity | null> {
    if (!isSnowflake(id)) return null;
    return tenantQuery(scope, this.accounts, 'account')
      .andWhere('account.id = :id AND account.deletedAt IS NULL', { id })
      .setLock('pessimistic_write')
      .getOne();
  }

  async update(scope: TenantScope, id: string, patch: CarrierAccountPatch): Promise<void> {
    await this.accounts.update(scope, { id }, { ...patch, updatedAt: new Date() });
  }

  async markDeleted(scope: TenantScope, id: string): Promise<void> {
    await this.accounts.update(scope, { id }, { deletedAt: new Date() });
  }
}
