import { DomainError, FINANCE_ERROR_CODES as C, type RefundView } from '@cod/shared';
import { DetailedError } from '../errors';

export class RefundNotFoundError extends DomainError {
  readonly code = C.REFUND_NOT_FOUND;

  constructor() {
    super('The business owes no such refund');
  }
}

export class RefundPaymentNotFoundError extends DomainError {
  readonly code = C.REFUND_PAYMENT_NOT_FOUND;

  constructor() {
    super('The refund has no such payment');
  }
}

export class MoreThanOwedError extends DetailedError {
  readonly code = C.MORE_THAN_OWED;

  readonly details: { readonly refund: RefundView };

  constructor(refund: RefundView) {
    super('A payment is at most what is still owed once the other refunds of the order are counted');
    this.details = { refund };
  }
}

export class CorrectionAbovePaymentError extends DomainError {
  readonly code = C.CORRECTION_ABOVE_PAYMENT;

  constructor() {
    super('A correction takes off at most what the payment still holds');
  }
}

export class RefundAboveProposalError extends DomainError {
  readonly code = C.REFUND_ABOVE_PROPOSAL;

  constructor() {
    super('Staff never raise a refund above the amount worked out for it');
  }
}

export class RefundChangedError extends DetailedError {
  readonly code = C.REFUND_CHANGED;

  readonly details: { readonly refund: RefundView };

  constructor(refund: RefundView) {
    super('The amount worked out for the refund is not the one staff saw');
    this.details = { refund };
  }
}

export class RefundBelowPaidError extends DomainError {
  readonly code = C.REFUND_BELOW_PAID;

  constructor() {
    super('A refund is never lowered below what was paid');
  }
}

export class RefundOrderNotFoundError extends DomainError {
  readonly code = 'finance.refund-order-not-found';

  constructor(codOrderId: string) {
    super(`The business has no order ${codOrderId} whose refunds are worked out`);
  }
}

export class CompensationParcelMissingError extends DomainError {
  readonly code = 'finance.compensation-parcel-missing';

  constructor() {
    super('A compensation names no parcel or no carrier');
  }
}

export class DueMissingError extends DomainError {
  readonly code = 'finance.due-missing';

  constructor() {
    super('A refund or compensation that was just opened cannot be read');
  }
}

export class DateInFutureError extends DomainError {
  readonly code = C.DATE_IN_FUTURE;

  constructor() {
    super('Money moves now at the latest');
  }
}
