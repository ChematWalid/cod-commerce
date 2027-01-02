import { DomainError, type LineProblem } from '@cod/shared';
import { ORDER_INTAKE_ERROR_CODES, STOCK_REFUSAL_STEP } from './constants';
import type { IntakeScreening } from './intake';

/** A step of building the Vendure order was refused (a variant gone, a state transition denied); rolls the intake back. */
export class OrderBuildRefusedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.ORDER_BUILD_REFUSED;
  constructor(
    readonly step: string,
    reason: string,
  ) {
    super(`Building the order was refused at "${step}": ${reason}`);
  }

  /** Whether stock ran short (sold out, or a lost stock race), the one refusal a fresh quote answers (D3434). */
  get stockShortfall(): boolean {
    return this.step === STOCK_REFUSAL_STEP;
  }
}

/**
 * The Vendure order's total after `ArrangingPayment` is not the quote's total `t` (ADR 0004 "Order total check"): the
 * intake rolls back instead of storing a total the buyer never saw.
 */
export class OrderTotalMismatchError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.ORDER_TOTAL_MISMATCH;
  constructor(
    readonly expected: number,
    readonly actual: number,
  ) {
    super(`The order total ${String(actual)} is not the quoted total ${String(expected)}`);
  }
}

/** An order's stored quote discounts are not a list of whole, non-negative amounts; never priced as zero. */
export class QuoteDiscountsInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.QUOTE_DISCOUNTS_INVALID;
  constructor() {
    super('The order carries quote discounts that cannot be read');
  }
}

/** One store whose channel the migrate converge could not provision, by id only. */
export interface OrderChannelConvergeFailure {
  readonly businessId: string;
  readonly storeId: string;
  readonly reason: string;
}

/** The migrate converge tried every store and some failed (D3407); the others were provisioned. */
export class OrderChannelConvergeFailedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.CHANNEL_CONVERGE_FAILED;
  constructor(
    readonly stores: number,
    readonly failures: readonly OrderChannelConvergeFailure[],
  ) {
    super(`${String(failures.length)} of ${String(stores)} store channels failed to get their COD order methods`);
  }
}

/** A draft the shared contract, or the quote request it stands for, refuses; answers `400` with only the code. */
export class IntakeDraftInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.DRAFT_INVALID;
  constructor() {
    super('The order draft is invalid');
  }
}

/** The signed store cannot take orders (no active store behind the context); answers an empty `404`. */
export class IntakeStoreUnavailableError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.STORE_UNAVAILABLE;
  constructor() {
    super('The store cannot take orders');
  }
}

/**
 * The intake transaction lost a race after pricing (D3405): the buyer's history or an offer's total use changed. It
 * rolls the transaction back; the buyer gets a fresh history-priced quote.
 */
export class IntakeRaceLostError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.RACE_LOST;
  constructor(readonly race: 'buyer' | 'usage') {
    super(`The intake lost the ${race} race`);
  }
}

/** A concurrent intake committed a claim of the same quote hash first: the unique index was the last guard (D3409). */
export class QuoteClaimConflictError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.QUOTE_CLAIM_CONFLICT;
  constructor() {
    super('The quote hash was claimed concurrently');
  }
}

/**
 * A hold release found its hold already gone under the row lock (D4507): a concurrent release or discard handled it
 * first. It rolls the release back, so two "Not spam" clicks place one order.
 */
export class HoldAlreadyHandledError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.HOLD_ALREADY_HANDLED;
  constructor() {
    super('The hold was already released or discarded');
  }
}

/**
 * Postgres could not be reached while an intake was being placed (D3424). It carries the screening in effect when the
 * fault struck (the store bucket's reason included), so a spooled submit is never counted or sent to siteverify twice
 * and keeps every hold reason; `cause` is the connection error.
 */
export class IntakeDegradedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.DEGRADED;
  /** Whether the shared store bucket already counted the submit (D3442), so the spool does not count it again. */
  readonly storeCounted: boolean;
  constructor(
    readonly screening: IntakeScreening,
    options: { readonly cause: unknown; readonly storeCounted: boolean },
  ) {
    super('The intake could not reach Postgres');
    this.cause = options.cause;
    this.storeCounted = options.storeCounted;
  }
}

/**
 * Why an intake answers 503: the spool is off, the token cannot be checked without the database, its delivery was
 * unresolved when signed (#358), the submit is over a rate bucket (D3493), or Valkey failed or the spool is full.
 */
export type IntakeUnavailableReason =
  'spool_disabled' | 'token_unverified' | 'delivery_unresolved' | 'over_limit' | 'spool_unavailable';

/** An intake that can neither be placed nor spooled (D3424): an empty `503`, the form keeps the buyer's data. */
export class IntakeUnavailableError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.UNAVAILABLE;
  constructor(
    readonly reason: IntakeUnavailableReason,
    options?: { readonly cause: unknown },
  ) {
    super(`The intake is unavailable (${reason})`);
    if (options !== undefined) this.cause = options.cause;
  }
}

/** Why a spooled token cannot carry a hold: it does not verify at its arrival, or its delivery is not resolved. */
export type SpoolUnholdableReason = 'unverified' | 'delivery_unresolved';

/**
 * A spooled token the signer refuses at its own arrival time (D3424), or that does not say its delivery resolved
 * (#358): it cannot carry a hold's totals, so its entry moves to the dead-letter stream.
 */
export class SpoolEntryUnholdableError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.SPOOL_ENTRY_UNHOLDABLE;
  constructor(readonly reason: SpoolUnholdableReason) {
    super(`The spooled token cannot carry a hold at its arrival (${reason})`);
  }
}

/**
 * A spool entry names a store its business does not own (ADR 0002): it was not written by this intake, which takes
 * both from the signed request, so it is never placed or held in either business; it goes to the dead letters.
 */
export class SpoolScopeMismatchError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.SPOOL_SCOPE_MISMATCH;
  constructor() {
    super('The spool entry names a store its business does not own');
  }
}

/** Why a merchant's order is refused: a line unavailable or short of stock, a pack that does not fit, no delivery price, or a lost race. */
export type DashboardOrderRefusal =
  | 'out_of_stock'
  | 'pack_refused'
  | 'too_many_units'
  | 'too_many_products'
  | 'delivery_unavailable'
  | 'race_lost'
  | 'store_unavailable'
  | 'invalid';

/**
 * A merchant's order (D4110) cannot be priced or placed: nothing was written. `race_lost` means the buyer ordered, or an
 * offer reached its limit, while it was priced; asking again prices it afresh. `store_unavailable` means the store is
 * archived or not set up for COD; `invalid` that today's rules refuse the order's details (D4123).
 */
export class DashboardOrderRefusedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.DASHBOARD_ORDER_REFUSED;
  constructor(
    readonly reason: DashboardOrderRefusal,
    readonly lineProblems: readonly LineProblem[] = [],
  ) {
    super(`The order cannot be placed: ${reason}`);
  }
}

export class StoreHasOpenOrdersError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.STORE_HAS_OPEN_ORDERS;

  constructor() {
    super(
      'This store still has orders that are not delivered, cancelled or returned. Finish or cancel them on the orders page, then archive the store.',
    );
  }
}

/** An edit would change the lines or the price of an order whose goods reached the buyer or came back (P5.S3). */
export class FixedOrderLinesError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.ORDER_LINES_FIXED;
  constructor(codOrderId: string) {
    super(`The lines and the price of order ${codOrderId} are fixed`);
  }
}
