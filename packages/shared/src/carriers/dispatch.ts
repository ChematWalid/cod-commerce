/** Our dispatch lifecycle of a parcel (D5108). Where the parcel is, is its `TrackingStatus`. */
export const PARCEL_STATES = ['dispatching', 'dispatched', 'failed', 'undispatched'] as const;
/** One of the {@link PARCEL_STATES}. */
export type ParcelState = (typeof PARCEL_STATES)[number];

/** The reasons a carrier itself may answer for one parcel it refused to create. */
export const CARRIER_REJECTIONS = [
  'wrongPhone',
  'provinceUnavailable',
  'townUnavailable',
  'senderBalanceRequired',
  'carrierRejected',
] as const;
/** One of the {@link CARRIER_REJECTIONS}. */
export type CarrierRejection = (typeof CARRIER_REJECTIONS)[number];

/** Why an order was not dispatched (D5112); the dashboard maps each to a translated phrase. */
export const DISPATCH_REASONS = [
  ...CARRIER_REJECTIONS,
  'carrierAuthFailed',
  'carrierRateLimited',
  'carrierUnavailable',
  'carrierNoAnswer',
  'stockShort',
  'locationShort',
  'locationInDoubt',
  /** The carrier may have an earlier parcel, and the member may not answer for parcels, so not send a second one. */
  'resendNotAllowed',
  'notConfirmed',
  /** The order was made for a parcel found at the carrier and taken back since: the buyer did not order it twice. */
  'madeForFoundParcel',
  'notFound',
  /** The order names no carrier account that still exists: one must be chosen. */
  'noCarrier',
  /**
   * The order exchanges another, and this account cannot take the first one's parcel back; or it is not that order's
   * latest exchange any more (D5310).
   */
  'exchangeUnavailable',
  /** Someone already put some of the order's units on a fulfilment by hand. */
  'partlyFulfilled',
  /** Parcels cannot be sent with this carrier yet (`connectOnly`). */
  'carrierNotReady',
  /** The business was suspended before the carrier was called. */
  'businessSuspended',
  /** Our own side kept failing before the carrier was called, so the parcel was given up (issue 627). */
  'dispatchFailed',
] as const;
/** One of the {@link DISPATCH_REASONS}. */
export type DispatchReason = (typeof DISPATCH_REASONS)[number];
