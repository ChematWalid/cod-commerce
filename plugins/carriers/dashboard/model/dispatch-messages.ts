import type { DispatchReason, OrderParcelView, ParcelCheck, ParcelState, TrackingStatus } from '@cod/shared';

/** The translated text of every reason an order was not dispatched: a new reason fails typecheck here. */
export const REASON_MESSAGE_IDS: Readonly<Record<DispatchReason, string>> = {
  wrongPhone: 'carriers.reason-wrong-phone',
  provinceUnavailable: 'carriers.reason-province-unavailable',
  townUnavailable: 'carriers.reason-town-unavailable',
  senderBalanceRequired: 'carriers.reason-sender-balance',
  carrierRejected: 'carriers.reason-rejected',
  carrierAuthFailed: 'carriers.reason-auth-failed',
  carrierRateLimited: 'carriers.reason-rate-limited',
  carrierUnavailable: 'carriers.reason-carrier-unavailable',
  carrierNoAnswer: 'carriers.reason-no-answer',
  stockShort: 'carriers.reason-stock-short',
  locationShort: 'carriers.reason-location-short',
  locationInDoubt: 'carriers.reason-location-in-doubt',
  resendNotAllowed: 'carriers.reason-resend-not-allowed',
  notConfirmed: 'carriers.reason-not-confirmed',
  madeForFoundParcel: 'carriers.reason-made-for-found-parcel',
  notFound: 'carriers.reason-not-found',
  noCarrier: 'carriers.reason-no-carrier',
  exchangeUnavailable: 'carriers.reason-exchange-unavailable',
  partlyFulfilled: 'carriers.reason-partly-fulfilled',
  carrierNotReady: 'carriers.reason-not-ready',
  businessSuspended: 'carriers.reason-business-suspended',
  dispatchFailed: 'carriers.reason-dispatch-failed',
};

/** The translated text of every tracking status. */
export const TRACKING_MESSAGE_IDS: Readonly<Record<TrackingStatus, string>> = {
  'awaiting-validation': 'carriers.tracking-awaiting-validation',
  'to-desk': 'carriers.tracking-to-desk',
  'in-desk': 'carriers.tracking-in-desk',
  'in-transit': 'carriers.tracking-in-transit',
  'arrived-at-province': 'carriers.tracking-arrived-at-province',
  'out-for-delivery': 'carriers.tracking-out-for-delivery',
  suspended: 'carriers.tracking-suspended',
  'delivery-failed': 'carriers.tracking-delivery-failed',
  returning: 'carriers.tracking-returning',
  delivered: 'carriers.tracking-delivered',
  returned: 'carriers.tracking-returned',
  lost: 'carriers.tracking-lost',
};

/** The translated text of every dispatch state of a parcel. */
export const STATE_MESSAGE_IDS: Readonly<Record<ParcelState, string>> = {
  dispatching: 'carriers.shipment-state-dispatching',
  dispatched: 'carriers.shipment-state-dispatched',
  failed: 'carriers.shipment-state-failed',
  undispatched: 'carriers.shipment-state-undispatched',
};

type Dispatched = Pick<NonNullable<OrderParcelView['parcel']>, 'state' | 'reason' | 'hasOwnOrder'>;

export function dispatchMessageIdsOf({ state, reason, hasOwnOrder }: Dispatched): {
  readonly state: string;
  readonly reason: string | null;
} {
  if (hasOwnOrder) return { state: 'carriers.shipment-own-order', reason: null };
  const why = state === 'failed' && reason !== null ? REASON_MESSAGE_IDS[reason] : null;
  return { state: STATE_MESSAGE_IDS[state], reason: why };
}

export const CHECK_MESSAGE_IDS: Readonly<Record<ParcelCheck, string>> = {
  amountUnsure: 'carriers.shipment-check-amount',
  orderNotShipped: 'carriers.shipment-check-not-shipped',
};
