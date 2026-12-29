import { DomainError } from '@cod/shared';

export class EndedParcelNotFoundError extends DomainError {
  readonly code = 'finance.ended-parcel-not-found';

  constructor(parcelId: string) {
    super(`The business has no parcel ${parcelId} of that order and store`);
  }
}
