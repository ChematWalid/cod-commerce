import type { FillOrderCostsBody, MissingCostView, TenantScope } from '@cod/shared';
import type { StoreScope } from './stock-desk.port';
import type { PageWindow } from './stock-reads.port';

export interface SoldVariant {
  readonly name: string;
  readonly ordersWithoutCost: number;
}

export interface FilledCosts extends Pick<FillOrderCostsBody, 'variantId' | 'unitCost'> {
  readonly filledAt: Date;
}

export interface MissingCosts {
  newestFirst(
    scope: TenantScope,
    storeIds: readonly string[],
    window: PageWindow<string>,
  ): Promise<readonly MissingCostView[]>;
  soldIn(store: StoreScope, variantId: string): Promise<SoldVariant | null>;
  fill(store: StoreScope, costs: FilledCosts): Promise<void>;
}
