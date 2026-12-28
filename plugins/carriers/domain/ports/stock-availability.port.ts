import type { TenantScope } from '@cod/shared';
import type { DispatchOrderFacts } from './dispatch-orders.port';

/** What a stock check reads of an order. */
export type StockOrder = Pick<DispatchOrderFacts, 'id' | 'storeId' | 'items'>;

/** Whether the goods of orders about to be dispatched are there (D5115). */
export interface StockAvailability {
  /** The ids of the `orders` whose goods can't leave now. Runs in the dispatch request's transaction, for up to 100 orders. */
  shortOrdersOf(scope: TenantScope, orders: readonly StockOrder[]): Promise<ReadonlySet<string>>;
}

export const STOCK_AVAILABILITY = Symbol('STOCK_AVAILABILITY');
