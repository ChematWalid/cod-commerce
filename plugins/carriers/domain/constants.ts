import { CARRIER_LIMITS, type ParcelState, QUEUES } from '@cod/shared';

/** The states of a parcel that is, or may soon be, at the carrier: an order has one such parcel at most (D5109). */
export const LIVE_PARCEL_STATES = ['dispatching', 'dispatched'] as const satisfies readonly ParcelState[];

export const NEVER_SENT_BY = ['carrier', 'member'] as const;
export type NeverSentBy = (typeof NEVER_SENT_BY)[number];

/** A webhook key is 128 random bits: it alone names the account, across businesses. */
export const WEBHOOK_KEY_BYTES = 16;
/** A webhook key as it is written: those bytes in lower-case hex. */
export const WEBHOOK_KEY_PATTERN = /^[0-9a-f]{32}$/;

/** How long a merchant's save waits for the carrier to check the credentials, before it goes on without. */
export const CREDENTIAL_CHECK_TIMEOUT_MS = 10_000;

/** The longest user agent an activity row keeps (order-ops' cap, D4113). */
export const ACTIVITY_USER_AGENT_MAX_LENGTH = 512;

/** How long one carrier call may take, every request of it together. Under the breaker's probe lease (60 s). */
export const CARRIER_CALL_TIMEOUT_MS = 30_000;
/** How long to wait after a "too many requests" that named no delay (M5). */
export const RATE_LIMITED_DEFAULT_DELAY_SECONDS = 30;
/**
 * How long a parcel that was never sent waits for a carrier that is down, before up to as much again is added. At least
 * the time a breaker stays open, or one open period would use up two tries (D5712).
 */
export const NOT_REACHED_DELAY_SECONDS = 60;
export const SILENCE_NOTE_MS = 3_600_000;
export const SILENCE_GAP_MAX_MS = 3 * 86_400_000;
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

/** The most calls one parcel starts: the dispatch queue's own attempts (D5112), whatever job each one ran in. */
export const MAX_CARRIER_CALLS = QUEUES.dispatch.attempts;
/** How long a job holds its parcel (B2): the longest carrier call and a minute to save what came of it. */
export const DISPATCH_LEASE_MS = CARRIER_CALL_TIMEOUT_MS + 60_000;
/**
 * How long before its next attempt a parcel put off is free again: its own job must never find it held, however exact
 * the queue's timer and our clocks are.
 */
export const PUT_OFF_MARGIN_MS = 1_000;
/** How long a failed attempt keeps the reconciler away: past the queue's own longest wait before the next one. */
export const DISPATCH_RETRY_HOLD_MS = QUEUES.dispatch.backoff.delayMs * 2 ** (QUEUES.dispatch.attempts - 1);
/** The longest a "too many requests" may put a parcel off, so a wrong `Retry-After` cannot hold an order for a day. */
export const RETRY_AFTER_MAX_SECONDS = 300;
/** How long to leave an account that someone is saving. */
export const ACCOUNT_CHANGED_DELAY_SECONDS = 2;
export const DISPATCH_GIVE_UP_MS = CARRIER_LIMITS.dispatchGiveUpMinutes * 60_000;
export const DISPATCH_WAIT_MS = CARRIER_LIMITS.dispatchWaitMinutes * 60_000;
export const DISPATCH_OVERDUE_MARGIN_MS = 15 * 60_000;
export const OVERDUE_RUN_PARCELS = 200;
/** How long a parcel must be left alone, or past its next attempt, before the reconciler takes its job for lost. */
export const DISPATCH_STALE_MS = 60_000;

/** How long after a parcel failed unanswered the carrier is still asked about it (issue 662). */
export const TAKEOVER_WINDOW_MS = 30 * 24 * 60 * 60_000;
/** How long after a carrier had no such parcel an unknown tracking number may ask again. */
export const TAKEOVER_EVENT_ASK_AGAIN_MS = 60_000;
/** The most parcels one report with an unknown number asks about. */
export const TAKEOVER_EVENT_PARCELS = 5;
/** How often the timed check asks about one parcel. */
export const TAKEOVER_TIMED_ASK_AGAIN_MS = 60 * 60_000;
/** How long after its create a carrier's "none" is proof the parcel was never made: past every adapter's own grace. */
export const TAKEOVER_SETTLED_AFTER_MS = 15 * 60_000;
/** How often the timed check asks again about a parcel the carrier said, that late, it does not have. */
export const TAKEOVER_NONE_ASK_AGAIN_MS = 6 * 60 * 60_000;
/** The most parcels one timed run asks about. */
export const TAKEOVER_RUN_PARCELS = 50;

export const LOOKUPS_UNANSWERED_MAX = 2;
export const LOOKUPS_UNANSWERED_WINDOW_MS = 120_000;

/** The detail of a parcel the carrier may have as an older version of the order, or under an older login (B1). */
export const OUTDATED_DETAIL = 'outdated';
/** The detail of a parcel taken over whose order could not follow it, so its cash is not expected yet. */
export const NOT_SHIPPED_DETAIL = 'orderNotShipped';

/** The platform meter and tracer every plugin's signals go to (ADR 0015). */
export const CARRIERS_METER_NAME = 'cod-platform';

/** The counters and histograms of carriers; every label is a catalogue key or a closed code. */
export const CARRIERS_METRICS = {
  attempts: 'dispatch_attempts_total',
  preflightFailures: 'dispatch_preflight_failures_total',
  accountsChanged: 'carrier_accounts_changed_total',
  dispatchDuration: 'dispatch_duration_seconds',
  callDuration: 'carrier_call_duration_seconds',
  parcelActions: 'parcel_actions_total',
  priceSyncs: 'carrier_price_syncs_total',
  takeovers: 'parcel_takeovers_total',
  locationShort: 'dispatch_location_short_total',
} as const;

/** The spans on the paths that wait on a carrier. */
export const CARRIERS_SPANS = {
  batch: 'carriers.dispatch.batch',
  parcel: 'carriers.dispatch.parcel',
  call: 'carriers.adapter.call',
  ownOrder: 'carriers.parcel.own_order',
} as const;

/** From a POST to a settled parcel: seconds, up to the reconciler's and the retries' time. */
export const DISPATCH_DURATION_BUCKETS_S = [1, 2, 5, 10, 30, 60, 120, 300, 600, 1800];
/** One carrier call, up to {@link CARRIER_CALL_TIMEOUT_MS}. */
export const CALL_DURATION_BUCKETS_S = [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];
export const MS_PER_SECOND = 1_000;
/** How long a caller's own step (saving a call's mark) may take inside a carrier call. */
export const OWN_STEP_TIMEOUT_MS = 10_000;
