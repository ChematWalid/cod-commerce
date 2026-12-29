import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';

export class EndedParcelNotFoundError extends DomainError {
  readonly code = 'finance.ended-parcel-not-found';

  constructor(parcelId: string) {
    super(`The business has no parcel ${parcelId} of that order and store`);
  }
}

export class ChargePayoutUndoneError extends DomainError {
  readonly code = C.CHARGE_PAYOUT_UNDONE;

  constructor() {
    super('The payout this charge came from was undone');
  }
}

export class ChargeAbovePayoutError extends DomainError {
  readonly code = C.CHARGE_ABOVE_PAYOUT;

  constructor() {
    super('A carrier takes back at most what it paid');
  }
}

export class ChargeOfLostParcelError extends DomainError {
  readonly code = C.CHARGE_OF_LOST_PARCEL;

  constructor() {
    super('A charge of a compensation is corrected on the compensation');
  }
}
