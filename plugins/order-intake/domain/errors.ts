import { DomainError } from '@cod/shared';
import { ORDER_INTAKE_ERROR_CODES } from './constants';

/** A step of building the Vendure order was refused (a variant gone, a state transition denied); rolls the intake back. */
export class OrderBuildRefusedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.ORDER_BUILD_REFUSED;
  constructor(
    readonly step: string,
    reason: string,
  ) {
    super(`Building the order was refused at "${step}": ${reason}`);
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
