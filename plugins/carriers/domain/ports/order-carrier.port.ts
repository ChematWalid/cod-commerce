import type { CodOrderState, TenantScope } from '@cod/shared';

/**
 * Who acts on an order (D4117): the business scope and the stores where they hold `orders.dispatch` and `orders.view`;
 * on the `assigned` ones (no `orders.view-all`) only the orders assigned to `administratorId`.
 */
export interface DispatchCaller {
  readonly scope: TenantScope;
  readonly storeIds: readonly string[];
  readonly assigned?: { readonly storeIds: readonly string[]; readonly administratorId: string };
}

/** The order actions' reach for `orders.dispatch`; `C` is the API surface's request context. */
export interface DispatchReach<C> {
  /**
   * Runs `work` in one tenant transaction as the caller.
   *
   * @throws a forbidden error when no store holds `orders.dispatch` and `orders.view`.
   */
  run<T>(ctx: C, work: (caller: DispatchCaller) => Promise<T>): Promise<T>;
}

/** What decides whether an order's carrier may change. */
export interface CarrierOrder {
  readonly storeId: string;
  readonly status: CodOrderState;
  readonly assigneeId: string | null;
}

/** The business's orders, owned by order intake. */
export interface CarrierOrders {
  /** The order `codOrderId`, or undefined. */
  find(scope: TenantScope, codOrderId: string): Promise<CarrierOrder | undefined>;
  /** Like {@link find}, with its row locked until the scope's transaction ends. */
  lock(scope: TenantScope, codOrderId: string): Promise<CarrierOrder | undefined>;
  setCarrier(
    scope: TenantScope,
    storeIds: readonly string[],
    codOrderId: string,
    carrierAccountId: string | null,
  ): Promise<boolean>;
}

/** An account someone is about to point at. */
export interface SharedAccounts {
  /**
   * Whether `id` is a live account of the business, held `FOR SHARE` until the scope's transaction ends, so a delete
   * (which locks it `FOR UPDATE`) waits (M13).
   */
  share(scope: TenantScope, id: string): Promise<boolean>;
}

/** Whether an order is, or may soon be, at a carrier (D5109). */
export interface LiveParcels {
  hasLive(scope: TenantScope, codOrderId: string): Promise<boolean>;
}

/** The business activity log, written in the scope's transaction. */
export interface OrderCarrierActivity {
  carrierChanged(scope: TenantScope, order: { readonly codOrderId: string; readonly storeId: string }): Promise<void>;
}
