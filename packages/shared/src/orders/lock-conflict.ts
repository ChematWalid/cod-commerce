/** The fields an error from node-postgres, TypeORM or a Node socket may carry. */
export interface ErrorFields {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly cause?: unknown;
  readonly driverError?: unknown;
  readonly errors?: unknown;
}

/** How deep {@link findWrappedError} follows wrapped errors: far past any real chain, and it ends a cyclic one. */
const WRAPPED_ERROR_MAX_DEPTH = 4;

const isObject = (value: unknown): value is ErrorFields => typeof value === 'object' && value !== null;

/** The errors `error` wraps: TypeORM's `driverError`, a `cause`, and an aggregate's (Node's happy eyeballs) `errors`. */
function wrapped(error: ErrorFields): unknown[] {
  const inner: unknown[] = [error.driverError, error.cause];
  if (Array.isArray(error.errors)) inner.push(...(error.errors as unknown[]));
  return inner.filter((value) => value !== undefined);
}

/** `error`, or the first error it wraps, that `matches`; undefined when none does. */
export function findWrappedError(
  error: unknown,
  matches: (fields: ErrorFields) => boolean,
  depth = 0,
): ErrorFields | undefined {
  if (!isObject(error) || depth > WRAPPED_ERROR_MAX_DEPTH) return undefined;
  if (matches(error)) return error;
  for (const inner of wrapped(error)) {
    const found = findWrappedError(inner, matches, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * The SQLSTATEs of a transaction Postgres rolled back because another held its rows (D5118): deadlock, serialization
 * failure and lock not available. The same transaction run again can succeed.
 */
export const LOCK_CONFLICT_SQLSTATES: readonly string[] = ['40P01', '40001', '55P03'];

/** The SQLSTATE of the lock conflict `error` is or wraps, or undefined when it is none. */
export function lockConflictCodeOf(error: unknown): string | undefined {
  const isConflict = ({ code }: ErrorFields): boolean =>
    typeof code === 'string' && LOCK_CONFLICT_SQLSTATES.includes(code);
  return findWrappedError(error, isConflict)?.code as string | undefined;
}

/** Whether `error` is, or wraps, a lock conflict of {@link LOCK_CONFLICT_SQLSTATES}. */
export const isLockConflict = (error: unknown): boolean => lockConflictCodeOf(error) !== undefined;

/** Counts the lock conflicts of the order flows, labelled `flow` and `outcome`; order-intake and order-ops both add. */
export const ORDER_DB_CONFLICT_METRIC = 'order_db_conflict_total';
/** One description for both plugins, so the SDK sees one instrument. */
export const ORDER_DB_CONFLICT_DESCRIPTION =
  'Order transactions Postgres aborted on a lock conflict, by flow and outcome';
/** The `event` of the warn line beside each count: flow, outcome and SQLSTATE only. */
export const ORDER_DB_CONFLICT_EVENT = 'order_db_conflict';

/** What became of a conflict: the transaction ran again, or the caller got the error. */
export const ORDER_DB_CONFLICT_OUTCOMES = ['retried', 'gave_up'] as const;
export type OrderDbConflictOutcome = (typeof ORDER_DB_CONFLICT_OUTCOMES)[number];

/** The labels of one count: `checkout` is every intake transaction (order, hold, release, discard), `action` a merchant's. */
export interface OrderDbConflictLabels extends Record<string, string> {
  readonly flow: 'checkout' | 'action';
  readonly outcome: OrderDbConflictOutcome;
}
