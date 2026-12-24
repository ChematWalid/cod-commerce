import { DomainError, type PARCEL_ACTION_ERROR_CODES, type TRACKING_ERROR_CODES } from '@cod/shared';

type Code =
  (typeof TRACKING_ERROR_CODES)[keyof typeof TRACKING_ERROR_CODES] | typeof PARCEL_ACTION_ERROR_CODES.AUTH_FAILED;

/** A tracking request refused; another business's or store's parcel is `parcel-not-found` (ADR 0002). */
export class TrackingRefusalError extends DomainError {
  constructor(readonly code: Code) {
    super(code);
  }
}
