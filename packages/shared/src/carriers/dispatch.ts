/** Our dispatch lifecycle of a parcel (D5108). Where the parcel is, is its `TrackingStatus`. */
export const PARCEL_STATES = ['dispatching', 'dispatched', 'failed'] as const;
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
  'notConfirmed',
  'notFound',
] as const;
/** One of the {@link DISPATCH_REASONS}. */
export type DispatchReason = (typeof DISPATCH_REASONS)[number];
