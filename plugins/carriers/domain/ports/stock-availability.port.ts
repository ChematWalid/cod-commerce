import type { TenantScope } from '@cod/shared';
import type { DispatchOrderFacts } from './dispatch-orders.port';

/** What a stock check reads of an order. */
export type StockOrder = Pick<DispatchOrderFacts, 'id' | 'storeId' | 'items'>;

/** Whether the goods of orders about to be dispatched are there (D5115). */
export interface StockAvailability {
  /** The ids of the `orders` that lack stock. Runs in the dispatch request's transaction, for up to 100 orders. */
  shortOrdersOf(scope: TenantScope, orders: readonly StockOrder[]): Promise<ReadonlySet<string>>;
}

/** The injection token of the {@link StockAvailability}; no order is short until P6.S1 binds the warehouse. */
export const STOCK_AVAILABILITY = Symbol('STOCK_AVAILABILITY');
