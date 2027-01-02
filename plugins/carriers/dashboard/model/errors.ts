import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  type CarrierFieldProblemsBody,
  ORDER_CARRIER_ERROR_CODES as O,
} from '@cod/shared';

/** A refusal of the carriers REST API: its status, the stable `code` of its body and any refused form fields. */
export class CarriersApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly fields: CarrierFieldProblemsBody['fields'] = [],
    /** The parcels that keep an account from being deleted. */
    readonly parcels = 0,
  ) {
    super(`The carriers API answered ${String(status)}`);
    this.name = 'CarriersApiError';
  }
}

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'carriers.error-invalid',
  [C.FIELDS_INVALID]: 'carriers.error-fields',
  [C.SYSTEM_UNAVAILABLE]: 'carriers.error-unavailable',
  [C.ASSIGNEE_NOT_ELIGIBLE]: 'carriers.error-assignee',
  [C.AUTH_FAILED]: 'carriers.error-auth',
  [C.NOT_FOUND]: 'carriers.error-not-found',
  [C.BUSY]: 'carriers.error-busy',
  [C.HAS_PARCELS]: 'carriers.error-has-parcels',
  [C.HAS_PARCELS_IN_DOUBT]: 'carriers.error-has-parcels-in-doubt',
  [C.CHANGED]: 'carriers.error-changed',
  [O.ORDER_NOT_FOUND]: 'carriers.error-order-not-found',
  [O.ORDER_NOT_CONFIRMED]: 'carriers.error-order-not-confirmed',
  [O.PARCEL_LIVE]: 'carriers.error-order-parcel',
  [O.PARCEL_NOT_FOUND]: 'carriers.error-parcel-answered',
  [O.PARCEL_ANSWERED]: 'carriers.error-parcel-answered',
  [O.PARCEL_FOUND]: 'carriers.error-parcel-found',
  [O.TRACKING_NUMBER_REQUIRED]: 'carriers.error-tracking-number-required',
  [O.CARRIER_PARCEL_ID_REQUIRED]: 'carriers.error-carrier-parcel-id-required',
  [O.TRACKING_NUMBER_TAKEN]: 'carriers.error-tracking-number-taken',
  [O.ORDER_CANNOT_FOLLOW]: 'carriers.error-order-cannot-follow',
  [O.PARCEL_NOT_BY_HAND]: 'carriers.error-parcel-not-by-hand',
  [O.PARCEL_COUNTED_SINCE]: 'carriers.error-parcel-counted-since',
};

const STATUS_MESSAGE_IDS: Readonly<Record<number, string>> = {
  403: 'carriers.error-forbidden',
  429: 'carriers.error-too-many',
};

/** The message that says what went wrong and what to do; any other failure reads as generic. */
export function errorMessageIdOf(error: unknown): string {
  if (!(error instanceof CarriersApiError)) return 'carriers.error-generic';
  const byCode = error.code === undefined ? undefined : CODE_MESSAGE_IDS[error.code];
  if (byCode !== undefined) return byCode;
  return STATUS_MESSAGE_IDS[error.status] ?? 'carriers.error-generic';
}

/** The numbers {@link errorMessageIdOf}'s message names. */
export const errorValuesOf = (error: unknown): { readonly parcels: number } => ({
  parcels: error instanceof CarriersApiError ? error.parcels : 0,
});

/** Whether the answer was a 403: the caller lacks a permission, which a retry would not change. */
export const isForbidden = (error: unknown): boolean => error instanceof CarriersApiError && error.status === 403;
