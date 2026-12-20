import type { OrderBuyerStanding, OrderListQuery, OrderListTab } from '@cod/shared';
import type { ListReach } from './order-ops-meter.port';

/** An order row as intake's list answers it (D4200): order-ops passes it through untouched. */
export type OrderListRow = Readonly<Record<string, unknown>>;

/** Where a page sits in the whole list (D4201): its end cursors, and whether rows lie either side. */
export interface OrderPageInfo {
  readonly startCursor: string | null;
  readonly endCursor: string | null;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

/** One keyset page of the list, newest first. */
export interface OrderListPage {
  readonly items: readonly OrderListRow[];
  readonly pageInfo: OrderPageInfo;
}

/** A tab's count; `capped` when an assigned-only part reached the cap, so the real number is higher (D4202). */
export interface OrderTabCount {
  readonly count: number;
  readonly capped: boolean;
}

/** The count of every tab of the list. */
export type OrderTabCounts = Readonly<Record<OrderListTab, OrderTabCount>>;

/**
 * The merchant order list and its tab counts within the reach of `ctx`'s caller (D3446): every row of a store where
 * they hold `orders.view-all`, their assigned rows where they hold `orders.view` alone.
 */
export interface OrderListPort<C> {
  /**
   * @throws {@link OrderListRefusedError} for a store the caller may not list, a cursor the list never issued, or a
   * filter it cannot apply
   */
  page(ctx: C, query: OrderListQuery): Promise<OrderListPage>;
  /** @throws {@link OrderListRefusedError} for a store the caller may not list */
  counts(ctx: C, query: OrderListQuery): Promise<OrderTabCounts>;
  /** `all` when the caller holds `orders.view-all` anywhere, else `assigned`: a metric label, not a permission check. */
  reachOf(ctx: C): ListReach;
}

/** The ban standing of the buyer phones on a page, within the business of `ctx`'s caller (#525). */
export interface OrderListStandings<C> {
  /** The standing of each of `phones` (E.164) the caller may learn; a phone left out has none to show. */
  of(ctx: C, phones: readonly string[]): Promise<ReadonlyMap<string, OrderBuyerStanding>>;
}
