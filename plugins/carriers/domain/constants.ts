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

/** How long one carrier call may take, every request of it together. Under the breaker's probe lease (60 s). */
export const CARRIER_CALL_TIMEOUT_MS = 30_000;
/** How long to wait after a "too many requests" that named no delay (M5). */
export const RATE_LIMITED_DEFAULT_DELAY_SECONDS = 30;
/** The code platform-jobs' breaker refuses a call with while it is open (D103). */
export const CIRCUIT_OPEN_CODE = 'jobs.circuit-open';

/** The only port a carrier is called on (D5122). */
export const CARRIER_PORT = 443;
/** How long one connection to a carrier may take, DNS and TLS included; the call's own time limit covers the rest. */
export const CARRIER_CONNECT_TIMEOUT_MS = 5_000;
/** The largest request body: a full dispatch batch is a few hundred KiB of JSON. */
export const CARRIER_REQUEST_MAX_BYTES = 1_024 * 1_024;
/** The largest answer read: a batch's label PDF is the biggest one. */
export const CARRIER_RESPONSE_MAX_BYTES = 10 * 1_024 * 1_024;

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
