/**
 * Where a parcel is, in no carrier's words (D5108). Adapters map their statuses onto this list; it is not our dispatch
 * lifecycle, which is `PARCEL_STATES`.
 */
export const TRACKING_STATUSES = [
  'awaiting-validation',
  'to-desk',
  'in-desk',
  'in-transit',
  'arrived-at-province',
  'out-for-delivery',
  'suspended',
  'delivery-failed',
  'returning',
  'delivered',
  'returned',
] as const;

/** One of the {@link TRACKING_STATUSES}. */
export type TrackingStatus = (typeof TRACKING_STATUSES)[number];
