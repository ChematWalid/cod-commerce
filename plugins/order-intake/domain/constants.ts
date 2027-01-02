import {
  COD_ORDER_STATES,
  type AddonRejectReason,
  type CodeRejectReason,
  type IntakeHoldReason,
  type OrderChannel,
  type SkipReason,
} from '@cod/shared';

/** The statuses a `cod_order` row can hold: the shared Vendure state list (D3406, D4101), dispatch states included. */
export const COD_ORDER_STATUSES = COD_ORDER_STATES;

/**
 * What a `cod_order_item` row is (#353): a cart line the buyer chose (`l[]`), a gift line a buy-x-get-y offer added
 * (`l[]` with `g`, D2504), or an add-on line (`a[]`, D2506). P4.S3 rebuilds the order's cart from it.
 */
export const COD_ORDER_ITEM_KINDS = ['cart', 'gift', 'addon'] as const;

/** The status of an order that never counts toward a buyer's history or per-buyer offer usage (D3416). */
export const CANCELLED_COD_ORDER_STATUS = 'Cancelled' satisfies (typeof COD_ORDER_STATUSES)[number];

/**
 * Why the engine drops an offer because of who the buyer is (D3404): its audience or its per-buyer limit. A
 * history-priced token that applied an offer the history quote drops for one of these reasons was signed against a
 * history that has changed since, so intake refuses it rather than honour a used-up or no-longer-eligible offer.
 */
export const BUYER_HISTORY_SKIP_REASONS = ['audience', 'per_buyer_limit'] as const satisfies readonly SkipReason[];

/**
 * The code refusals that read the buyer's history: the per-buyer limit, and `not_eligible`, which is how the engine
 * words a code's audience miss. The token binds the cart, wilaya and delivery, so on the same request `not_eligible`
 * can only come from the buyer or from a merchant edit, and refusing the latter just costs the buyer one re-submit.
 */
export const BUYER_HISTORY_CODE_REJECT_REASONS = [
  'per_buyer_limit',
  'not_eligible',
] as const satisfies readonly CodeRejectReason[];

/** The add-on refusal that may read the buyer's history: `not_eligible` covers an add-on offer's audience miss. */
export const BUYER_HISTORY_ADDON_REJECT_REASONS = ['not_eligible'] as const satisfies readonly AddonRejectReason[];

/** How long the same token and device get the original answer again instead of `QUOTE_USED` (D3409). */
export const REPLAY_WINDOW_MS = 60_000;

/** The channel of an order placed through `POST /store/orders`: the server sets it, never the client (D3402). */
export const STOREFRONT_INTAKE_CHANNEL = 'storefront' satisfies OrderChannel;

/** The channel of an order a merchant places from the dashboard (D4110); also its pricing channel (D2420). */
export const DASHBOARD_INTAKE_CHANNEL = 'dashboard' satisfies OrderChannel;

/** The public code of a draft the contract refuses (`400`); k6 posts `{}` and expects it (P3.S5a). */
export const INTAKE_DRAFT_INVALID_CODE = 'order.invalid-draft';

/** The public code of an intake the spam gate refuses (`403`, D3427). */
export const INTAKE_REFUSED_CODE = 'order.refused';

/** The meter the platform's metrics live on (P3.S5a ADR 0015): order intake adds its counter to it (D3418). */
export const PLATFORM_METER_NAME = 'cod-platform';

/**
 * Counts honoured intakes whose history recompute drifted from the token total (ADR 0004, D3418): the order was placed
 * at the token total. It is not the 409 `QUOTE_MISMATCH` answer, which `orders_intake_total{result="mismatch"}` counts.
 */
export const QUOTE_MISMATCH_METRIC = 'pricing_quote_mismatch_total';

/** The submit's signals on the platform meter (P4 phase-end S1, #507): one count per answer, one duration. */
export const INTAKE_SUBMIT_METRICS = {
  total: 'orders_intake_total',
  duration: 'order_intake_duration_seconds',
} as const;

/** The phases of a submit (issue 553): each is a span `order_intake.<phase>` and a series of the phase histogram. */
export type IntakePhase = 'verify_token' | 'buyer_snapshot' | 'quote' | 'gate' | 'place';

export const INTAKE_PHASE_DURATION_METRIC = 'intake_phase_duration_seconds';

/** Seconds: a phase is a part of the submit, so its buckets start lower than {@link INTAKE_SUBMIT_BUCKETS_S}. */
export const INTAKE_PHASE_BUCKETS_S = [0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.4, 0.6, 1, 2, 5];

export const PACK_ORDERS_METRIC = 'pack_orders_total';

/** The counters of the flows around the submit, on the platform meter (issue 553). */
export const INTAKE_FLOW_METRICS = {
  spoolReplays: 'intake_spool_replay_total',
  abandonedSends: 'abandoned_checkout_events_total',
  visitorFlushes: 'visitor_flush_total',
} as const;

/** Times an intake transaction runs at most when Postgres aborts it on a lock conflict (D5118). */
export const INTAKE_TRANSACTION_MAX_TRIES = 3;

/** The wait before a second try, in ms, doubled by up to 100 % jitter and grown with each try: 25-50, then 50-100. */
export const INTAKE_RETRY_BASE_DELAY_MS = 25;

/** The submit span of the platform tracer. */
export const INTAKE_SUBMIT_SPAN = 'order_intake.submit';

/** The `result` label of `orders_intake_total`: the intake's answer kinds, or `error` when the submit threw, whatever the status it ends as (a 400 or 404 included). */
export type IntakeSubmitResult = (typeof INTAKE_SUBMIT_RESULTS)[number];

/** Every `result` value, each started at 0 at bootstrap so a first 409 or 403 has an `increase()` for its alert. */
export const INTAKE_SUBMIT_RESULTS = ['accepted', 'held', 'mismatch', 'used', 'refused', 'spooled', 'error'] as const;

export const MS_PER_SECOND = 1000;

/** Seconds: around the 600 ms intake p95 target (system-design §10) up to the 5 s a stuck stock lock would take. */
export const INTAKE_SUBMIT_BUCKETS_S = [0.05, 0.1, 0.2, 0.4, 0.6, 1, 2, 5];

/** Valkey key part of the replay cache: `{APP_ENV}:quote:used:<hash>` (D3409). */
export const REPLAY_CACHE_KEY_PART = 'quote:used';

/** Seconds a replay cache entry lives; the tables stay the truth after it expires (D3409). */
export const REPLAY_CACHE_TTL_SECONDS = 3600;

/** Valkey key part of the in-flight marker: `{APP_ENV}:intake:inflight:<hash>:<device>` (#334, D4508). */
export const INFLIGHT_KEY_PART = 'intake:inflight';

/** Seconds an in-flight marker lives: longer than an intake takes, short enough that a later retry is no twin. */
export const INFLIGHT_TTL_SECONDS = 10;

/** The longest a copy the screening would hold waits for its in-flight twin's claim (#334, D4508). */
export const TWIN_CLAIM_WAIT_MS = 2000;

/** How often that wait looks for the twin's claim. */
export const TWIN_CLAIM_POLL_MS = 100;

/** Valkey command timeout of the replay cache: an outage costs one short wait, then the tables answer. */
export const REPLAY_CACHE_TIMEOUT_MS = 250;

/** Advisory lock key prefixes of the intake transaction (D3405); the business is part of every key. */
export const INTAKE_LOCK_KEYS = { quote: 'intake-quote', buyer: 'intake-buyer' } as const;

/**
 * The build step a stock shortfall is refused at (D3434): the only build refusal the intake answers with a fresh
 * quote, since the buyer can order what is left. Every other refused step is a store setup fault that a re-submit
 * would hit again, so it fails as a logged 500.
 */
export const STOCK_REFUSAL_STEP = 'stock';
export const PACK_CONTENTS_STEP = 'packContents';
export const SENT_LINES_STEP = 'sentLines';
export const ORIGINAL_ORDER_STEP = 'originalOrder';

/**
 * Build steps refused because the store is not set up to take a COD order (no COD delivery method, the COD payment
 * method disabled): a merchant's order answers "store unavailable" for them, not a fault of the server (D4123).
 */
export const STORE_SETUP_REFUSAL_STEPS: readonly string[] = ['setShippingMethod', 'addCodPayment'];

/**
 * How long intake waits for Turnstile's siteverify (D3412): shorter than sign-up's, since the buyer is waiting on the
 * order; a timeout reads as `unavailable`, a signal that never holds the order (D3413).
 */
export const INTAKE_CHALLENGE_TIMEOUT_MS = 1500;

/** Turnstile's own siteverify endpoint, used unless `TURNSTILE_SITEVERIFY_URL` points at a stub (D3431). */
export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** The hold reason of each over-limit intake bucket (D3410), in the order the buckets are counted. */
export const INTAKE_BUCKET_HOLD_REASONS = {
  device: 'RATE_LIMIT_DEVICE',
  ip: 'RATE_LIMIT_IP',
  store: 'RATE_LIMIT_STORE',
} as const satisfies Record<string, IntakeHoldReason>;

/** Days an `intake_hold` row is kept for the spam review before it expires (D3411). */
export const INTAKE_HOLD_RETENTION_DAYS = 30;

/*
 * Protocol identifiers of the ADR 0004/0009 order mechanics (D3406, D3407): the codes Vendure stores on each channel's
 * shipping method, payment method and promotion, and the codes of the configurable operations behind them.
 */

/** The code of each store channel's "COD delivery" shipping method. */
export const COD_SHIPPING_METHOD_CODE = 'cod-delivery';
/** The code of each store channel's cash-on-delivery payment method. */
export const COD_PAYMENT_METHOD_CODE = 'cod';
/** The payment handler that authorizes a COD payment: the money is collected at the door. */
export const COD_PAYMENT_HANDLER_CODE = 'cod';
/** The eligibility checker that admits the COD payment only on an intake transaction (ADR 0009 §12). */
export const COD_PAYMENT_ELIGIBILITY_CODE = 'cod-intake-only';
/** The shipping calculator that charges the quote's shipping `sh`. */
export const QUOTE_SHIPPING_CALCULATOR_CODE = 'quote-shipping';
/** The promotion condition that holds when an order carries quote discounts. */
export const QUOTE_DISCOUNTS_CONDITION_CODE = 'has-quote-discounts';
/** The promotion action that applies the quote's order discounts `d[]`. */
export const QUOTE_DISCOUNTS_ACTION_CODE = 'quote-discounts';

/** The country of every COD shipping address: the platform delivers in Algeria only. */
export const ORDER_COUNTRY_CODE = 'DZ';

/** Hex characters of the phone hash in a guest customer's email (D3408). */
export const GUEST_EMAIL_HASH_LENGTH = 16;
/** The reserved domain of guest customer emails: `.invalid` never resolves, so no mail can leave (D3408). */
export const GUEST_EMAIL_DOMAIN = 'buyers.invalid';

/** Stores one converge page reads (D3407): the most tenancy's store directory answers, as in delivery pricing. */
export const CONVERGE_PAGE_SIZE = 500;

/** Machine-readable codes of the order mechanics' internal errors; none reaches a buyer as such. */
export const ORDER_INTAKE_ERROR_CODES = {
  STORE_HAS_OPEN_ORDERS: 'order-intake.store-has-open-orders',
  ORDER_BUILD_REFUSED: 'order-intake.order-build-refused',
  ORDER_TOTAL_MISMATCH: 'order-intake.order-total-mismatch',
  QUOTE_DISCOUNTS_INVALID: 'order-intake.quote-discounts-invalid',
  CHANNEL_CONVERGE_FAILED: 'order-intake.channel-converge-failed',
  ORDER_LINES_FIXED: 'order-intake.order-lines-fixed',
  DRAFT_INVALID: INTAKE_DRAFT_INVALID_CODE,
  STORE_UNAVAILABLE: 'order-intake.store-unavailable',
  RACE_LOST: 'order-intake.race-lost',
  QUOTE_CLAIM_CONFLICT: 'order-intake.quote-claim-conflict',
  HOLD_ALREADY_HANDLED: 'order-intake.hold-already-handled',
  DEGRADED: 'order-intake.degraded',
  UNAVAILABLE: 'order-intake.unavailable',
  SPOOL_ENTRY_UNHOLDABLE: 'order-intake.spool-entry-unholdable',
  SPOOL_SCOPE_MISMATCH: 'order-intake.spool-scope-mismatch',
  COD_ORDER_CURSOR_INVALID: 'order-intake.cod-order-cursor-invalid',
  COD_ORDER_FILTER_INVALID: 'order-intake.cod-order-filter-invalid',
  COD_ORDER_STORE_REFUSED: 'order-intake.cod-order-store-refused',
  STOCK_WARNINGS_REFUSED: 'order-intake.stock-warnings-refused',
  ABANDONED_BODY_INVALID: 'abandoned.invalid-body',
  VISITOR_BODY_INVALID: 'visitor.invalid-body',
  /** A merchant's order cannot be placed as entered: a line unavailable or short of stock, the delivery unpriced, or a race. */
  DASHBOARD_ORDER_REFUSED: 'order-intake.dashboard-order-refused',
} as const;

/** Intake answers are one buyer's and never cached, as the storefront quotes (D3303). */
export const INTAKE_CACHE_CONTROL = 'private, no-store';

/** Rows a merchant `codOrders` page holds when the caller names no size (D3419). */
export const COD_ORDER_PAGE_DEFAULT = 50;

/** The most rows one `codOrders` page holds, whatever the caller asks (D3419). */
export const COD_ORDER_PAGE_MAX = 100;

/** Days an `abandoned_checkout` row is kept after its last send or conversion (D3422, system-design retention). */
export const ABANDONED_RETENTION_DAYS = 90;

/** The abandoned-checkout purge's scheduled task id (D120 heartbeat). */
export const ABANDONED_PURGE_TASK_ID = 'abandoned-checkout-purge';

/** Daily at 03:45 UTC, a quiet hour: a missed run is made up by the next, which finds every row past the cutoff. */
export const ABANDONED_PURGE_SCHEDULE = '45 3 * * *';

/** Businesses one purge page reads from tenancy's directory: the most it answers (as `CONVERGE_PAGE_SIZE`). */
export const ABANDONED_PURGE_BUSINESS_PAGE = 500;

/** Rows one purge statement deletes, oldest first: short statements, so a large backlog never holds long locks. */
export const ABANDONED_PURGE_BATCH_SIZE = 1000;

/** The purge task's timeout: five minutes, as the partition maintenance's. */
export const ABANDONED_PURGE_TIMEOUT_MS = 300_000;

/**
 * How long one purge run deletes before it stops between batches: under the task's timeout, which only abandons the
 * run's promise. Rows left are still past the cutoff at the next daily run, which deletes them.
 */
export const ABANDONED_PURGE_BUDGET_MS = 240_000;

/** The `intake_hold` expiry purge's scheduled task id (D4515, D120 heartbeat). */
export const INTAKE_HOLD_PURGE_TASK_ID = 'intake-hold-purge';

/** Daily at 04:15 UTC: a missed run is made up by the next, which finds every hold past its `expiresAt`. */
export const INTAKE_HOLD_PURGE_SCHEDULE = '15 4 * * *';

/** Businesses one hold purge page reads from tenancy's directory. */
export const INTAKE_HOLD_PURGE_BUSINESS_PAGE = 500;

/** Holds one purge statement deletes, oldest first: short statements, no long locks. */
export const INTAKE_HOLD_PURGE_BATCH_SIZE = 1000;

/** The hold purge task's timeout: five minutes, as the abandoned-checkout purge's. */
export const INTAKE_HOLD_PURGE_TIMEOUT_MS = 300_000;

/** How long one hold purge run deletes before it stops between batches, under the timeout. */
export const INTAKE_HOLD_PURGE_BUDGET_MS = 240_000;
/** Also counted by the sign-up check in `plugins/auth` (`surface` tells them apart). */
export const TURNSTILE_VERIFICATIONS_METRIC = 'turnstile_verifications_total';
