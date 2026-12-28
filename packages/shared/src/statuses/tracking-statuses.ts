/** The stages a carrier, or a member's ordinary update, may report; adapters map their words onto them. */
export const CARRIER_TRACKING_STATUSES = [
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

export type CarrierTrackingStatus = (typeof CARRIER_TRACKING_STATUSES)[number];

/** Where a parcel is; `lost` is said by a member alone. */
export const TRACKING_STATUSES = [...CARRIER_TRACKING_STATUSES, 'lost'] as const;

export type TrackingStatus = (typeof TRACKING_STATUSES)[number];
