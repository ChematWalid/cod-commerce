import type { GoodsPlace, TenantScope } from '@cod/shared';
import type { DispatchedParcel, GoodsMove, GoodsOut } from '../goods-out';
import type { UnitsAtPlace } from '../locations/placed-units';

export interface StockedOrder {
  readonly codOrderId: string;
  readonly storeId: string;
}

export interface LockedOrderRow {
  readonly names: ReadonlyMap<string, string | null>;
  readonly lostEndId: string | null;
  readonly place: GoodsPlace;
  readonly hasReachedBuyer: boolean;
}

export interface OrderStockLocks {
  order(scope: TenantScope, order: StockedOrder): Promise<LockedOrderRow>;
  dispatchedParcel(scope: TenantScope, order: StockedOrder): Promise<DispatchedParcel | null>;
  stock(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export interface LostPlace extends UnitsAtPlace {
  readonly shelfCounts: number;
}

export interface LostPlaces {
  of(scope: TenantScope, order: StockedOrder, variantId: string): Promise<readonly LostPlace[]>;
  replace(scope: TenantScope, order: StockedOrder, variantId: string, places: readonly LostPlace[]): Promise<void>;
}

export interface GoodsBook {
  movesOf(scope: TenantScope, order: StockedOrder): Promise<readonly GoodsMove[]>;
  outOf(scope: TenantScope, order: StockedOrder): Promise<ReadonlyMap<string, GoodsOut>>;
  start(scope: TenantScope, order: StockedOrder, variantId: string, goods: GoodsOut): Promise<void>;
  change(scope: TenantScope, order: StockedOrder, variantId: string, goods: GoodsOut): Promise<void>;
  markTold(scope: TenantScope, movementIds: readonly string[]): Promise<void>;
}
