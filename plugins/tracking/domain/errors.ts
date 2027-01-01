import {
  type ContradictedReturn,
  DomainError,
  type MOVE_CONFLICT_CODE,
  type PARCEL_ACTION_ERROR_CODES,
  TRACKING_ERROR_CODES,
} from '@cod/shared';

type Code =
  | (typeof TRACKING_ERROR_CODES)[keyof typeof TRACKING_ERROR_CODES]
  | typeof PARCEL_ACTION_ERROR_CODES.AUTH_FAILED
  | typeof MOVE_CONFLICT_CODE;

/** A tracking request refused; another business's or store's parcel is `parcel-not-found` (ADR 0002). */
export class TrackingRefusalError extends DomainError {
  constructor(readonly code: Code) {
    super(code);
  }
}

export class ReturnsContradictedError extends TrackingRefusalError {
  constructor(
    readonly returns: readonly ContradictedReturn[],
    readonly mayReverse = true,
  ) {
    super(TRACKING_ERROR_CODES.RETURNS_CONTRADICTED);
  }
}

export class LossOutsideItsOwnActionError extends DomainError {
  readonly code = 'tracking.loss-outside-its-own-action';

  constructor() {
    super('Only marking a parcel lost says that it is');
  }
}

export class UnknownParcelEndError extends DomainError {
  readonly code = 'tracking.parcel-end-unknown';

  constructor(readonly parcelId: string) {
    super(`The history of parcel ${parcelId} does not tell how it ended`);
  }
}
