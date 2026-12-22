import type { ParcelState } from '@cod/shared';

/** The states of a parcel that is, or may soon be, at the carrier: an order has one such parcel at most (D5109). */
export const LIVE_PARCEL_STATES = ['dispatching', 'dispatched'] as const satisfies readonly ParcelState[];

/** A webhook key is 128 random bits: it alone names the account, across businesses. */
export const WEBHOOK_KEY_BYTES = 16;
/** A webhook key as it is written: those bytes in lower-case hex. */
export const WEBHOOK_KEY_PATTERN = /^[0-9a-f]{32}$/;

/** How long a merchant's save waits for the carrier to check the credentials, before it goes on without. */
export const CREDENTIAL_CHECK_TIMEOUT_MS = 10_000;

/** The longest user agent an activity row keeps (order-ops' cap, D4113). */
export const ACTIVITY_USER_AGENT_MAX_LENGTH = 512;

/** How long a price sync waits for the carrier's whole price list. */
export const PRICE_SYNC_TIMEOUT_MS = 30_000;

/** The route that chooses one order's carrier; its body is `orderCarrierUpdateSchema`. */
export const ORDER_CARRIER_ROUTE = '/orders/:id/carrier';

/** The stable codes of {@link ORDER_CARRIER_ROUTE}, beside the account codes. */
export const ORDER_CARRIER_ERROR_CODES = {
  /** No order within the caller's reach has this id: another business's and unknown alike (404). */
  ORDER_NOT_FOUND: 'carriers.order-not-found',
  /** Only a Confirmed order can be given a carrier (409). */
  ORDER_NOT_CONFIRMED: 'carriers.order-not-confirmed',
  /** The order is at a carrier, or on its way there (409). */
  PARCEL_LIVE: 'carriers.order-has-parcel',
} as const;

/** One of the {@link ORDER_CARRIER_ERROR_CODES}. */
export type OrderCarrierErrorCode = (typeof ORDER_CARRIER_ERROR_CODES)[keyof typeof ORDER_CARRIER_ERROR_CODES];

/** The code order-ops' `ActionStores` refuses an action with when Postgres aborted it on a lock conflict (D5118). */
export const MOVE_CONFLICT_CODE = 'order-ops.move-conflict';
