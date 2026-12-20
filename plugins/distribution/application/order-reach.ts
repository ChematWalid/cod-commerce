import type { TenantScope } from '@cod/shared';

/**
 * Who assigns by hand (D4401, R1), within the order actions' `orders.edit` reach: `storeIds` are the stores holding
 * `orders.edit` and `orders.view`; on the `assigned` ones (no `orders.view-all`) the caller sees only the orders
 * assigned to `administratorId` and may hand none of them away.
 */
export interface AssignCaller {
  readonly scope: TenantScope;
  readonly storeIds: readonly string[];
  readonly assigned?: { readonly storeIds: readonly string[]; readonly administratorId: string };
  /** The acting administrator for the timeline row, null for a superadmin. */
  readonly actorId: number | null;
}

/** The manual assign's reach and transactions (D4401, B1); `C` is the API surface's request context. */
export interface OrderReach<C> {
  /**
   * Runs `work` in its own tenant transaction as the caller.
   *
   * @throws a forbidden error when no store holds `orders.edit`, `orders.view` and `orders.view-all`.
   */
  run<T>(ctx: C, work: (caller: AssignCaller) => Promise<T>): Promise<T>;
}

/** The injection token of the {@link OrderReach}. */
export const ORDER_REACH = Symbol('DistributionOrderReach');

/** The stores the summary reads within (D4424); `C` is the API surface's request context. */
export interface SummaryReach<C> {
  /**
   * The stores where the caller holds `orders.view-all` (with `orders.view`).
   *
   * @throws a forbidden error when the active store does not hold `orders.view-all`.
   */
  storeIdsOf(ctx: C): Promise<readonly string[]>;
}

/** The injection token of the {@link SummaryReach}. */
export const SUMMARY_REACH = Symbol('DistributionSummaryReach');
