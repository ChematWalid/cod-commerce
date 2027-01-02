import { asOperationContext, PlatformStoreLookup, storeActorOf, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { Permission, RequestContext } from '@vendure/core';
import { EveryStoreNeededError, StoreStockForbiddenError } from '../domain/errors';
import type { StockReach } from '../domain/ports/stock-reads.port';
import { INVENTORY_KEYS as K } from './permissions';

interface MemberReach extends StockReach {
  readonly isEveryStore: boolean;
}

@Injectable()
export class StockReaches {
  constructor(private readonly lookup: PlatformStoreLookup) {}

  async listing(
    ctx: RequestContext,
    named: readonly string[] | undefined,
    key: PermissionKey = K.view,
  ): Promise<StockReach> {
    return within(await this.reachOf(ctx, key), named);
  }

  async locating(ctx: RequestContext, named: readonly string[] | undefined): Promise<StockReach> {
    const reach = await this.listing(ctx, named);
    const storeIds = reach.storeIds.filter((storeId) => reach.placedStoreIds.has(storeId));
    if (storeIds.length === 0) throw new StoreStockForbiddenError();
    return { ...reach, storeIds };
  }

  async counting(ctx: RequestContext, named: readonly string[] | undefined): Promise<StockReach> {
    const reach = await this.reachOf(ctx, K.view);
    if (named === undefined && !reach.isEveryStore) throw new EveryStoreNeededError();
    return within(reach, named);
  }

  private async reachOf(ctx: RequestContext, viewing: PermissionKey): Promise<MemberReach> {
    const stores = await this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId);
    const live = stores.filter(({ status }) => status !== 'archived');
    const holding = (key: PermissionKey): string[] => {
      const { channelIds } = storeActorOf(ctx, vendurePermissionName(key) as unknown as Permission);
      const channels = new Set(channelIds.map(String));
      return live.filter(({ channelId }) => channels.has(String(channelId))).map(({ id }) => id);
    };
    const storeIds = holding(viewing);
    return {
      storeIds,
      pricedStoreIds: new Set(holding(K.viewPrices)),
      placedStoreIds: new Set(holding(K.viewLocations)),
      packagingStoreIds: new Set(holding(K.viewPackaging)),
      isEveryStore: storeIds.length === live.length,
    };
  }
}

function within(reach: MemberReach, named: readonly string[] | undefined): StockReach {
  const { storeIds, pricedStoreIds, placedStoreIds, packagingStoreIds } = reach;
  if (named?.every((storeId) => storeIds.includes(storeId)) === false) throw new StoreStockForbiddenError();
  const wanted = named === undefined ? storeIds : [...new Set(named)];
  return { storeIds: wanted, pricedStoreIds, placedStoreIds, packagingStoreIds };
}
