/** The stable codes of the order-ops domain errors and refusals; the API surfaces map them, never their messages. */
export const ORDER_OPS_ERROR_CODES = {
  ILLEGAL_TRANSITION: 'order-ops.illegal-transition',
  CANCEL_REASON_REQUIRED: 'order-ops.cancel-reason-required',
  CANCEL_NOTE_REQUIRED: 'order-ops.cancel-note-required',
  CANCEL_REASON_ARCHIVED: 'order-ops.cancel-reason-archived',
  CANCEL_REASON_UNKNOWN: 'order-ops.cancel-reason-unknown',
  PRE_CONFIRM_CHECK_FAILED: 'order-ops.pre-confirm-check-failed',
  /** A restore refused because a line's variant no longer has the units (D4112, 422 `RESTORE_OUT_OF_STOCK`). */
  RESTORE_OUT_OF_STOCK: 'order-ops.restore-out-of-stock',
  /** A restore refused because Vendure's own `cancelOrder` set every line to 0 (ADR 0009 §1). */
  RESTORE_LINES_CANCELLED: 'order-ops.restore-lines-cancelled',
  /** A cancel or un-confirm refused while a fulfilment holds the units: Vendure sold them; cancel the fulfilment first. */
  CANCEL_FULFILMENT_FIRST: 'order-ops.cancel-fulfilment-first',
  /** Another transition of the same order committed first; this one rolled back with its stock moves (409). */
  MOVE_CONFLICT: 'order-ops.move-conflict',
  /** The order's channels belong to more than one store, so its read-model row is ambiguous. */
  ORDER_STORE_AMBIGUOUS: 'order-ops.order-store-ambiguous',
  COD_ORDER_ROW_MISSING: 'order-ops.cod-order-row-missing',
  CUSTOM_STATUS_UNKNOWN: 'order-ops.custom-status-unknown',
  /** A cancel reason or custom status name the business already uses (unique index, 409). */
  NAME_TAKEN: 'order-ops.name-taken',
  INVALID_INPUT: 'order-ops.invalid-input',
  /** Two first saves of a business's settings raced; the loser may retry. */
  SETTINGS_CONFLICT: 'order-ops.settings-conflict',
  /** No order of the caller's stores has this public id: another business's, another store's and unknown alike. */
  ORDER_NOT_FOUND: 'order-ops.order-not-found',
  /** A set-status names neither a settable API status nor an active custom order status of the business. */
  ORDER_STATUS_UNKNOWN: 'order-ops.order-status-unknown',
  /** A pre-confirm check refused the confirm; its reason rides along (D4105, 422). */
  CONFIRM_BLOCKED: 'order-ops.confirm-blocked',
  /** The order was placed without a device id, so there is no device to trust. */
  DEVICE_MISSING: 'order-ops.device-missing',
  /** Only a pending order is marked as spam (D4114), and only a confirmable one looked ahead at (D4124, 409). */
  ORDER_NOT_PENDING: 'order-ops.order-not-pending',
  /** The order already holds {@link ORDER_COMMENT_MAX_PER_ORDER} comments, deleted ones counted (422). */
  COMMENT_LIMIT_REACHED: 'order-ops.comment-limit-reached',
  /** No live comment of the order has this id: a deleted, another order's or another business's alike (404). */
  COMMENT_NOT_FOUND: 'order-ops.comment-not-found',
  /** A merchant's order has a line that is unavailable or short of stock (D4110, 422). */
  ORDER_OUT_OF_STOCK: 'order-ops.order-out-of-stock',
  /** A merchant's order goes where the store's delivery fees price nothing (D4110, 422). */
  DELIVERY_UNAVAILABLE: 'order-ops.delivery-unavailable',
  /** The buyer ordered, or an offer reached its limit, while a merchant's order was priced; asking again re-prices (409). */
  ORDER_CHANGED: 'order-ops.order-changed',
  /** A merchant's order is for a store that is archived or not set up for COD (D4123, 409). */
  STORE_UNAVAILABLE: 'order-ops.store-unavailable',
  /** A dashboard create or duplicate came without its `Idempotency-Key` (D4300, 400). */
  IDEMPOTENCY_KEY_REQUIRED: 'order-ops.idempotency-key-required',
  /** A known idempotency key came with another body or target (D4300, 422). */
  IDEMPOTENCY_KEY_REUSED: 'order-ops.idempotency-key-reused',
  /** A known idempotency key has no order yet: its first call is still running or never completed (D4300, 409). */
  IDEMPOTENCY_CLAIM_UNFINISHED: 'order-ops.idempotency-claim-unfinished',
  /** An edit changes items, buyer or delivery of an order past dispatch, or with a live fulfilment (409). */
  ORDER_NOT_EDITABLE: 'order-ops.order-not-editable',
  /** An edit that changes nothing the agent can change (422). */
  NOTHING_TO_EDIT: 'order-ops.nothing-to-edit',
  /** An edited cart names a variant the store cannot sell today (422, with the ids). */
  EDIT_VARIANT_UNAVAILABLE: 'order-ops.edit-variant-unavailable',
  /**
   * A create or edit re-prices to another total than the one the agent saw (D4301, 409); nothing is written. An edit's
   * refusal carries the fresh preview; a create's does not: the client re-calls `/orders/quote`.
   */
  ORDER_TOTAL_CHANGED: 'order-ops.order-total-changed',
  /** The order's COD payment is settled, or it has not exactly one live payment: its amount cannot follow an edit (409). */
  EDIT_PAYMENT_LOCKED: 'order-ops.edit-payment-locked',
  /** The manual discounts would take more than the goods after the engine's discounts (D4303, 422). */
  MANUAL_DISCOUNT_EXCEEDS_GOODS: 'order-ops.manual-discount-exceeds-goods',
  /** No such manual discount on that order: unknown, another order's or another business's (404). */
  MANUAL_DISCOUNT_NOT_FOUND: 'order-ops.manual-discount-not-found',
  /** A manual shipping price needs `orders.discount` on the order's store (D4303, 403). */
  DISCOUNT_PERMISSION_REQUIRED: 'order-ops.discount-permission-required',
  /** A client history asked for a phone that is not the order's, or of a masked order (D4305, 403). */
  CLIENT_HISTORY_REFUSED: 'order-ops.client-history-refused',
} as const;

/** What a cancel records when no reason is chosen: the store has none, or does not require one. */
export const NO_REASON_GIVEN = 'no-reason-given';

/** What an `order_event` row records: a status change, an edit, a comment or an assignment (D4103). */
export const ORDER_EVENT_KINDS = ['status', 'edit', 'comment', 'assignment'] as const;

/**
 * Comments one order may hold, deleted ones counted, so a scripted add/delete loop cannot grow its timeline without
 * bound (D4121).
 */
export const ORDER_COMMENT_MAX_PER_ORDER = 200;

/** Latest `order_event` rows one timeline read answers (D4121): the comment cap plus far more moves than an order makes. */
export const ORDER_TIMELINE_MAX_EVENTS = 500;

/** The partitioned timeline table (D4103, ADR 0016 §3). */
export const ORDER_EVENT_TABLE = 'order_event';

/** Months of `order_event` kept behind the current one (ADR 0016 §3). */
export const ORDER_EVENT_RETAIN_MONTHS = 24;

/** Months of `order_event` partitions made ahead of the current one, as the activity log's. */
export const ORDER_EVENT_PREMAKE_MONTHS = 3;

/** Why an expired `order_event` partition is kept: ADR 0016 archives it before the drop, and no archive exists yet. */
export const ORDER_EVENT_ARCHIVE_PENDING_REASON = 'archive target not built (ADR 0016: order_event export)';

/** A business's order settings before it saves any (second-pass.md "Status settings"). */
export const DEFAULT_ORDER_SETTINGS = {
  requireCancelReason: false,
  useLabelStatuses: false,
  suggestedSeededAt: null,
} as const;

/** The nightly read-model consistency check (ADR 0009 Consequences); 03:30 UTC, before the abandoned purge. */
export const CONSISTENCY_CHECK_TASK_ID = 'order-read-model-consistency';
export const CONSISTENCY_CHECK_SCHEDULE = '30 3 * * *';
export const CONSISTENCY_CHECK_TIMEOUT_MS = 600_000;
/** Rows one keyset page of the check reads. */
export const CONSISTENCY_CHECK_BATCH_SIZE = 2000;
/** Drifted orders one run names in the log; the rest only count in its total line (a mass drift writes no flood). */
export const CONSISTENCY_DRIFT_LOG_MAX = 100;
/** The OTel counter of drifted orders found per run, on the platform meter. */
export const CONSISTENCY_DRIFT_METRIC = 'order_read_model_drift_total';
export const CONSISTENCY_METER_NAME = 'cod-platform';

/** Longest user agent a settings activity row keeps, as rbac's own rows. */
export const ACTIVITY_USER_AGENT_MAX_LENGTH = 512;
