/**
 * What a member asks the carrier of parcels it already has (P5.S2, D5206). `undispatch` and `validate` change the
 * parcel, so it has one of them open at most; `refresh` only reads where it is.
 */
export const PARCEL_ACTION_KINDS = ['undispatch', 'validate', 'refresh'] as const;
/** One of the {@link PARCEL_ACTION_KINDS}. */
export type ParcelActionKind = (typeof PARCEL_ACTION_KINDS)[number];

/** `refused`: the carrier said no. `failed`: it was not asked, gave no answer, or its answer could not be applied. */
export const PARCEL_ACTION_STATUSES = ['open', 'done', 'refused', 'failed'] as const;
/** One of the {@link PARCEL_ACTION_STATUSES}. */
export type ParcelActionStatus = (typeof PARCEL_ACTION_STATUSES)[number];

/** Why the worker itself ended an action as `failed`; tracking adds its own codes when it settles one. */
export const PARCEL_ACTION_ERROR_CODES = {
  /** Every try went unanswered. The parcel is as it was, and asking again is safe. */
  NO_ANSWER: 'carriers.no-answer',
  /** The carrier has been down for a while, so it was not asked. */
  UNAVAILABLE: 'carriers.unavailable',
  /** The carrier refuses the credentials until they are saved again. */
  AUTH_FAILED: 'carriers.auth-failed',
  RATE_LIMITED: 'carriers.rate-limited',
  ACCOUNT_NOT_FOUND: 'carriers.account-not-found',
  BUSINESS_SUSPENDED: 'carriers.business-suspended',
  /** The carrier did what was asked, but we could not record it: someone must look. */
  SETTLE_FAILED: 'tracking.settle-failed',
} as const;
/** One of the {@link PARCEL_ACTION_ERROR_CODES}. */
export type ParcelActionErrorCode = (typeof PARCEL_ACTION_ERROR_CODES)[keyof typeof PARCEL_ACTION_ERROR_CODES];
