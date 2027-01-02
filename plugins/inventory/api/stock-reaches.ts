import {
  asOperationContext,
  PlatformStoreLookup,
  storeActorOf,
  StoreNamesService,
  tenantOf,
} from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { Permission, RequestContext } from '@vendure/core';
import { EveryStoreNeededError, StoreStockForbiddenError } from '../domain/errors';
import type { StockReach } from '../domain/ports/stock-reads.port';
import { INVENTORY_KEYS as K } from './permissions';

interface MemberReach extends StockReach {
  readonly isEveryStore: boolean;
}

interface PricingReach extends Pick<StockReach, 'storeIds'> {
  readonly fillableStoreIds: ReadonlySet<string>;
  readonly storeNames: ReadonlyMap<string, string>;
}

type StoreAccess = Awaited<ReturnType<PlatformStoreLookup['findStoreAccess']>>[number];

@Injectable()
export class StockReaches {
  constructor(
    private readonly lookup: PlatformStoreLookup,
    private readonly names: StoreNamesService,
  ) {}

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

  /** The stores whose past prices the member may see, archived ones too: the profit report still counts what they sold. */
  async pricing(ctx: RequestContext, named: readonly string[] | undefined): Promise<PricingReach> {
    const stores = await this.storesOf(ctx);
    const storeIds = idsHolding(ctx, K.viewPrices, stores);
    assertAmong(storeIds, named);
    const isOpen = holdsHere(ctx, K.editPrices);
    return {
      storeIds: named ?? storeIds,
      fillableStoreIds: new Set(isOpen ? idsHolding(ctx, K.editPrices, stores) : []),
      storeNames: await this.names.namesOf(asOperationContext(ctx), tenantOf(ctx).businessId),
    };
  }

  async assertFills(ctx: RequestContext, storeId: string): Promise<void> {
    const stores = await this.storesOf(ctx);
    for (const key of [K.viewPrices, K.editPrices]) assertAmong(idsHolding(ctx, key, stores), [storeId]);
  }

  private storesOf(ctx: RequestContext): Promise<readonly StoreAccess[]> {
    return this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId);
  }

  private async reachOf(ctx: RequestContext, viewing: PermissionKey): Promise<MemberReach> {
    const live = (await this.storesOf(ctx)).filter(({ status }) => status !== 'archived');
    const holding = (key: PermissionKey): string[] => idsHolding(ctx, key, live);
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

const vendureKeyOf = (key: PermissionKey): Permission => vendurePermissionName(key) as unknown as Permission;

const holdsHere = (ctx: RequestContext, key: PermissionKey): boolean => ctx.userHasPermissions([vendureKeyOf(key)]);

function idsHolding(ctx: RequestContext, key: PermissionKey, stores: readonly StoreAccess[]): string[] {
  const channels = new Set(storeActorOf(ctx, vendureKeyOf(key)).channelIds.map(String));
  return stores.filter(({ channelId }) => channels.has(String(channelId))).map(({ id }) => id);
}

function assertAmong(storeIds: readonly string[], named: readonly string[] | undefined): void {
  if (named?.every((storeId) => storeIds.includes(storeId)) === false) throw new StoreStockForbiddenError();
}

function within(reach: MemberReach, named: readonly string[] | undefined): StockReach {
  const { storeIds, pricedStoreIds, placedStoreIds, packagingStoreIds } = reach;
  assertAmong(storeIds, named);
  const wanted = named === undefined ? storeIds : [...new Set(named)];
  return { storeIds: wanted, pricedStoreIds, placedStoreIds, packagingStoreIds };
}
