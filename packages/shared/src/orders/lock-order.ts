/**
 * The row locks an order flow takes, in the one order every flow takes them (D4905, D4967): the Vendure order rows,
 * then the parcel rows (P5.S1), then the offer and code use counters, then the stock-level rows. Two flows that each
 * take their locks in this order never wait on each other in a cycle, so Postgres never aborts one of them (40P01).
 */
export const ORDER_LOCK_ORDER = ['orderRows', 'parcelRows', 'counters', 'stock'] as const;

/**
 * Orders ids for locking within one kind (stock rows by variant id, D4967): ascending for numeric ids, so two flows
 * locking the same rows from lines in another order never cross.
 */
export const compareLockIds = (left: string, right: string): number =>
  left.length - right.length || left.localeCompare(right);

/** One kind of row lock of {@link ORDER_LOCK_ORDER}. */
export type OrderLock = (typeof ORDER_LOCK_ORDER)[number];

/** A flow's lock-taking steps, keyed by the lock each one takes first; a flow names only the locks it takes. */
export type OrderLockSteps = Partial<Record<OrderLock, () => Promise<unknown>>>;

/**
 * Runs a flow's lock-taking steps in {@link ORDER_LOCK_ORDER}, each after the one before it ends, so no flow orders
 * its locks itself. Placement, the edit, the merge, a dispatch and every process move (cancel, restore, a
 * superadmin's transition) go through it.
 */
export async function inOrderLockOrder(steps: OrderLockSteps): Promise<void> {
  for (const lock of ORDER_LOCK_ORDER) await steps[lock]?.();
}
