import type { DashboardOrderClient, TenantScope } from '@cod/shared';
import type { CopiedLine } from '../duplicate';

/** What a duplicate copies of an order (D4110): its number, the total it was placed at, its buyer and its lines. */
export interface OrderCopy {
  readonly orderNumber: string | null;
  /** Whole DZD. */
  readonly total: number;
  readonly client: DashboardOrderClient;
  readonly lines: readonly CopiedLine[];
}

/** An order a merchant enters: the buyer and the cart lines; never a price. */
export interface MerchantOrder {
  readonly client: DashboardOrderClient;
  readonly lines: readonly { readonly variantId: string; readonly quantity: number }[];
}

/** A merchant order priced at today's prices: whole DZD. */
export interface OrderTotals {
  readonly total: number;
  readonly shipping: number;
  readonly discounts: number;
}

/** A placed merchant order: its public id and its number. */
export interface PlacedOrder {
  readonly id: string;
  readonly orderNumber: string;
}

/** Reads the order a merchant duplicates; the caller has already found it within its reach. */
export interface OrderCopyPort {
  /** The business's order `id`, or null for none. */
  find(scope: TenantScope, id: string): Promise<OrderCopy | null>;
}

/** Prices and places merchant orders in a store of the business, in the caller's transaction (D4100, D4110). */
export interface OrderPlacerPort {
  quote(scope: TenantScope, storeId: string, order: MerchantOrder): Promise<OrderTotals>;
  /**
   * Places `order` at the total {@link quote} gives now.
   *
   * @throws {OrderPlacementRefusedError} when a line is short, the delivery unpriced, or the buyer's history changed.
   */
  place(scope: TenantScope, storeId: string, order: MerchantOrder): Promise<PlacedOrder>;
}
