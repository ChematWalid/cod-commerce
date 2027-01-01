import { type CompensationView, DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { DetailedError } from '../errors';

export class CompensationNotFoundError extends DomainError {
  readonly code = C.COMPENSATION_NOT_FOUND;

  constructor() {
    super('No carrier owes the business such a compensation');
  }
}

export class CompensationEntryNotFoundError extends DomainError {
  readonly code = C.COMPENSATION_ENTRY_NOT_FOUND;

  constructor() {
    super('The compensation has no such payment, money given back or money kept');
  }
}

export class CompensationNoteRequiredError extends DomainError {
  readonly code = C.COMPENSATION_NOTE_REQUIRED;

  constructor() {
    super('Lowering what is expected needs a note');
  }
}

export class CompensationReversedError extends DomainError {
  readonly code = C.COMPENSATION_REVERSED;

  constructor() {
    super('Nothing is expected for a parcel that is not lost');
  }
}

export class CompensationNotReversedError extends DomainError {
  readonly code = C.COMPENSATION_NOT_REVERSED;

  constructor() {
    super('Only the money of a parcel that is not lost is given back or kept');
  }
}

export class MoreThanToAnswerError extends DomainError {
  readonly code = C.MORE_THAN_TO_ANSWER;

  constructor() {
    super('At most what was received is given back or kept');
  }
}

export class CompensationAnsweredError extends DomainError {
  readonly code = C.COMPENSATION_ANSWERED;

  constructor() {
    super('A payment is never corrected below what was given back or kept of it');
  }
}

export class CorrectionAboveEntryError extends DomainError {
  readonly code = C.CORRECTION_ABOVE_ENTRY;

  constructor() {
    super('A correction takes off at most what the entry still holds');
  }
}

export class CompensationChangedError extends DetailedError {
  readonly code = C.COMPENSATION_CHANGED;

  readonly details: { readonly compensation: CompensationView };

  constructor(compensation: CompensationView) {
    super('The amount expected for the parcel is not the one staff saw');
    this.details = { compensation };
  }
}

export class GivenBackChargeMissingError extends DomainError {
  readonly code = 'finance.given-back-charge-missing';

  constructor() {
    super('The carrier has no charge for money given back from its next payout');
  }
}
