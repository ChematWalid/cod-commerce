import type { DayRange, MissingCostView, MissingPackagingCostView, TenantScope } from '@cod/shared';
import type { StockCaller, StoreScope } from './stock-desk.port';
import type { PageWindow } from './stock-reads.port';

export interface CostGap {
  readonly name: string;
  readonly missing: number;
}

export interface FilledCosts {
  readonly id: string;
  readonly unitCost: number;
  readonly filledAt: Date;
}

export interface FillableCosts {
  lock(caller: StockCaller, id: string): Promise<unknown>;
  find(store: StoreScope, id: string): Promise<CostGap | null>;
  fill(store: StoreScope, costs: FilledCosts): Promise<void>;
  tell(caller: StockCaller, filled: { readonly id: string; readonly name: string }): Promise<void>;
}

export interface CostReach extends DayRange {
  readonly storeIds: readonly string[];
}

type WithoutRights<View> = Omit<View, 'storeName' | 'isStoreArchived' | 'mayFill'>;
export type MissingCost = WithoutRights<MissingCostView>;
export type MissingPackagingCost = WithoutRights<MissingPackagingCostView>;

export interface MissingCosts {
  newestFirst(scope: TenantScope, reach: CostReach, window: PageWindow<string>): Promise<readonly MissingCost[]>;
}

export interface MissingPackagingCosts {
  all(scope: TenantScope, reach: CostReach): Promise<readonly MissingPackagingCost[]>;
}
