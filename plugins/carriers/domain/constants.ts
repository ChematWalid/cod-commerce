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
