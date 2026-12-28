import type { CartLineFacts, DashboardOrderClient, PackProblem, TenantScope } from '@cod/shared';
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
  readonly lines: readonly CartLineFacts[];
  /** The carrier account of the order it duplicates, never a client's value; absent, the store's default. */
  readonly carrierAccountId?: string;
}

/**
 * A merchant order priced at today's prices: whole DZD. The totals price the available lines only, so a form shows them
 * as final only when `unavailableVariantIds` and `packProblems` are empty and `deliveryPriced` is true; otherwise placing it is refused.
 */
export interface OrderTotals {
  readonly total: number;
  readonly shipping: number;
  readonly discounts: number;
  /** The cart's variants that cannot be ordered today (gone, disabled, out of stock, another store's). */
  readonly unavailableVariantIds: readonly string[];
  /** The cart's packs that cannot be ordered as they are, and why. */
  readonly packProblems: readonly PackProblem[];
  /** Whether the store's delivery fees price the buyer's commune and delivery type. */
  readonly deliveryPriced: boolean;
}

/** A placed merchant order: its public id, its number and the total it was placed at (whole DZD). */
export interface PlacedOrder {
  readonly id: string;
  readonly orderNumber: string;
  readonly total: number;
}

/** Reads the order a merchant duplicates; the caller has already found it within its reach. */
export interface OrderCopyPort {
  /** The business's order `id`, or null for none. */
  find(scope: TenantScope, id: string): Promise<OrderCopy | null>;
}

/** Prices and places merchant orders in a store of the business, in the caller's transaction (D4100, D4110). */
export interface OrderPlacerPort {
  /** @throws {OrderPlacementRefusedError} when the store is archived or the order's details are refused today. */
  quote(scope: TenantScope, storeId: string, order: MerchantOrder): Promise<OrderTotals>;
  /**
   * Places `order` at the total {@link quote} gives now.
   *
   * @throws {PackRefusedError} when a pack cannot be ordered as it is.
   * @throws {OrderPlacementRefusedError} when a line is short, the delivery unpriced, the buyer's history changed, or
   * the store is archived or not set up for COD.
   */
  place(scope: TenantScope, storeId: string, order: MerchantOrder): Promise<PlacedOrder>;
}
