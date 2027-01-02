import {
  asOperationContext,
  requestContextOf,
  StoreSettingsReader,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { type TenantScope, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ChannelService, type RequestContext } from '@vendure/core';
import { In } from 'typeorm';
import { parseCoreId } from '../domain/core-id';
import { ProductSettingsEntity } from './product-settings.entity';
import { VendureProductFactsQuery } from './vendure-product-facts.query';

/** What a parcel needs to know of one product. */
export interface ProductParcelFacts {
  readonly allowParcelOpening: boolean;
  /** The name the merchant wants on the parcel instead of the product's; null when none is set. */
  readonly nameInDelivery: string | null;
  /** Null when none is set, or the product was deleted. */
  readonly weightGrams: number | null;
}

/**
 * The parcel facts of a store's products (P5.S1, M14), business-scoped with no actor, for carriers: the settings rows
 * and Vendure's weights. It finds the store's channel itself, so a worker may call it with a context on any channel.
 */
@Injectable()
export class ProductParcelFactsReader {
  private readonly settings: TenantRepository<ProductSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly stores: StoreSettingsReader,
    private readonly channels: ChannelService,
    private readonly products: VendureProductFactsQuery,
  ) {
    this.settings = repositories.for(ProductSettingsEntity);
  }

  /**
   * The facts of each of `productIds` (as an order's lines record them) that `storeId` has; an unknown, another store's
   * or another business's product is left out. A product without settings does not allow opening, as in the editor.
   */
  async of(
    scope: TenantScope,
    storeId: string,
    productIds: readonly string[],
  ): Promise<ReadonlyMap<string, ProductParcelFacts>> {
    const ids = [...new Set(productIds.map(parseCoreId).filter((id) => id !== undefined))];
    const onStore = ids.length === 0 ? undefined : await this.contextOn(scope, storeId);
    if (onStore === undefined) return new Map();
    const facts = new Map<string, ProductParcelFacts>();
    for (const { productId, weight } of await this.products.weights(onStore, ids)) {
      facts.set(productId, { allowParcelOpening: false, nameInDelivery: null, weightGrams: weight });
    }
    const rows = await this.settings.find(scope, { where: { storeId, productId: In(ids) } });
    for (const { productId, allowParcelOpening, nameInDelivery } of rows) {
      const weightGrams = facts.get(productId)?.weightGrams ?? null;
      facts.set(productId, { allowParcelOpening, nameInDelivery, weightGrams });
    }
    return facts;
  }

  /** Whether `storeId` has the product today, hidden or a draft too; a deleted one it has not. */
  async hasLive(scope: TenantScope, storeId: string, productId: string): Promise<boolean> {
    const id = parseCoreId(productId);
    if (id === undefined) return false;
    const onStore = await this.contextOn(scope, storeId);
    return onStore !== undefined && (await this.products.weights(onStore, [id])).length > 0;
  }

  /** `scope`'s context on the store's channel, in the same transaction; undefined when the business has no such store. */
  private async contextOn(scope: TenantScope, storeId: string): Promise<RequestContext | undefined> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('Parcel facts are read within a request or a job');
    const store = await this.stores.settingsOf(asOperationContext(ctx), scope.businessId, toStoreId(storeId));
    const channel = store === null ? undefined : await this.channels.findOne(ctx, store.channelId);
    return channel === undefined ? undefined : ctx.copy(channel);
  }
}
