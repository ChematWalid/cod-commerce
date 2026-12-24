import { DomainError, TRACKING_ERROR_CODES } from '@cod/shared';

type Code = (typeof TRACKING_ERROR_CODES)[keyof typeof TRACKING_ERROR_CODES];

/** A tracking request refused; another business's or store's parcel is `parcel-not-found` (ADR 0002). */
export class TrackingRefusalError extends DomainError {
  constructor(readonly code: Code) {
    super(code);
  }
}
