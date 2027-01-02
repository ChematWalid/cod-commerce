import type { MissingCostView, MissingPackagingCostView, TenantScope } from '@cod/shared';
import type { StockCaller, StoreScope } from './stock-desk.port';
import type { PageWindow } from './stock-reads.port';

/** What lacks a price of one variant or packaging, by the name it has now. */
export interface CostGap {
  readonly name: string;
  readonly missing: number;
}

export interface FilledCosts {
  readonly id: string;
  readonly unitCost: number;
  readonly filledAt: Date;
}

/** Goods or packaging whose missing prices can be filled in; `find` answers null for what the store never sold or lost. */
export interface FillableCosts {
  lock(caller: StockCaller, id: string): Promise<unknown>;
  find(store: StoreScope, id: string): Promise<CostGap | null>;
  fill(store: StoreScope, costs: FilledCosts): Promise<void>;
  tell(caller: StockCaller, filled: { readonly id: string; readonly name: string }): Promise<void>;
}

/** The instants of the report whose gaps are asked for; every gap without it. */
export interface CostRange {
  readonly from: Date;
  readonly before: Date;
}

export interface CostReach {
  readonly storeIds: readonly string[];
  readonly range: CostRange | undefined;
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
