import { DomainError } from '@cod/shared';
import { ORDER_INTAKE_ERROR_CODES, STOCK_REFUSAL_STEP } from './constants';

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

/** The buckets and Turnstile are not wired yet (P3.S4 Task 9): every submit fails closed before any engine work. */
export class IntakeScreeningUnavailableError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.SCREENING_UNAVAILABLE;
  constructor() {
    super('The intake cannot screen submits yet');
  }
}

/** A screening produced a hold reason before holds are written (P3.S4 Task 9); fails instead of placing the order. */
export class IntakeHoldUnavailableError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.HOLD_UNAVAILABLE;
  constructor() {
    super('The intake must be held, and holds are not written yet');
  }
}
