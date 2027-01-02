import { CANCEL_REFUSAL_CODES, PARCEL_IN_DOUBT_CODE } from '@cod/shared';

/** The stable codes of the order-ops domain errors and refusals; the API surfaces map them, never their messages. */
export const ORDER_OPS_ERROR_CODES = {
  ILLEGAL_TRANSITION: 'order-ops.illegal-transition',
  ...CANCEL_REFUSAL_CODES,
  PRE_CONFIRM_CHECK_FAILED: 'order-ops.pre-confirm-check-failed',
  /** A restore refused because a line's variant no longer has the units (D4112, 422 `RESTORE_OUT_OF_STOCK`). */
  RESTORE_OUT_OF_STOCK: 'order-ops.restore-out-of-stock',
  /** A restore refused because Vendure's own `cancelOrder` set every line to 0 (ADR 0009 §1). */
  RESTORE_LINES_CANCELLED: 'order-ops.restore-lines-cancelled',
  /** A restore refused because an offer or code of the order reached its usage limit meanwhile (D4902, 422). */
  RESTORE_OFFER_LIMIT: 'order-ops.restore-offer-limit',
  /** A cancel or un-confirm refused while a fulfilment holds the units: Vendure sold them; cancel the fulfilment first. */
  CANCEL_FULFILMENT_FIRST: 'order-ops.cancel-fulfilment-first',
  VENDURE_CANCEL_REFUSED: 'order-ops.vendure-cancel-refused',
  VENDURE_ORDER_CHANGE_REFUSED: 'order-ops.vendure-order-change-refused',
  VENDURE_DRAFT_REFUSED: 'order-ops.vendure-draft-refused',
  VENDURE_PAYMENT_REFUSED: 'order-ops.vendure-payment-refused',
  VENDURE_FULFILMENT_REFUSED: 'order-ops.vendure-fulfilment-refused',
  VENDURE_IMPORT_REFUSED: 'order-ops.vendure-import-refused',
  VENDURE_STOCK_LOCATION_REFUSED: 'order-ops.vendure-stock-location-refused',
  VENDURE_PRODUCT_REMOVAL_REFUSED: 'order-ops.vendure-product-removal-refused',
  VENDURE_STOCK_REFUSED: 'order-ops.vendure-stock-refused',
  VENDURE_STORE_DELETE_REFUSED: 'order-ops.vendure-store-delete-refused',
  GOODS_ARRIVED: 'order-ops.goods-arrived',
  PARCEL_LIVE: 'order-ops.parcel-live',
  PARCEL_IN_DOUBT: PARCEL_IN_DOUBT_CODE,
  PARCEL_ANSWER_FORBIDDEN: 'order-ops.parcel-answer-forbidden',
  PARCEL_ANSWER_OUTDATED: 'order-ops.parcel-answer-outdated',
  SHIPMENT_MISSING: 'order-ops.shipment-missing',
  SHIPMENT_CHANGED: 'order-ops.shipment-changed',
  ORDER_ENDED: 'order-ops.order-ended',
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
  PACK_REFUSED: 'order-ops.pack-refused',
  TOO_MANY_UNITS: 'order-ops.too-many-units',
  TOO_MANY_PRODUCTS: 'order-ops.too-many-products',
  /** A merchant's order goes where the store's delivery fees price nothing (D4110, 422). */
  DELIVERY_UNAVAILABLE: 'order-ops.delivery-unavailable',
  EDIT_DELIVERY_UNPRICED: 'order-ops.edit-delivery-unpriced',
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
  EDIT_PERMISSION_REQUIRED: 'order-ops.edit-permission-required',
  /** A client history asked for a phone that is not the order's, or of a masked order (D4305, 403). */
  CLIENT_HISTORY_REFUSED: 'order-ops.client-history-refused',
  /** The orders list names a store the caller may not list: another business's, unknown or out of reach (403). */
  LIST_STORE_REFUSED: 'order-ops.list-store-refused',
  LIST_STOCK_REFUSED: 'order-ops.list-stock-refused',
  /** The orders list was given an `after` or `before` it never issued (400). */
  LIST_CURSOR_INVALID: 'order-ops.list-cursor-invalid',
  /** The orders list was given a filter it cannot apply, such as `assignee=me` with no administrator (400). */
  LIST_FILTER_INVALID: 'order-ops.list-filter-invalid',
  /** An order export whose filter finds more than `ORDER_EXPORT_MAX_ROWS` orders (422, D4209). */
  EXPORT_TOO_MANY_ROWS: 'order-ops.export-too-many-rows',
  /** No export of the caller's whole stores has this id: another business's, another store's and unknown alike (404). */
  EXPORT_NOT_FOUND: 'order-ops.export-not-found',
  /** One order of a bulk change failed for a fault of the server, not a refusal; the rest went on (D4210, 500). */
  BULK_INTERNAL: 'order-ops.bulk-internal',
  /** The order has no pending twin within the caller's reach, or they stopped being twins (D4807, 409). */
  ORDER_MERGE_NO_TWIN: 'order-ops.order-merge-no-twin',
  /** An order of a merge is no longer pending (D4803, 409). */
  ORDER_MERGE_NOT_PENDING: 'order-ops.order-merge-not-pending',
  /** A restore of an order merged into another (D4810, 409). */
  ORDER_MERGE_RESTORE_REFUSED: 'order-ops.order-merge-restore-refused',
  /** A restore of a cancelled exchange: its credit and goods may be on another one by now (P5.S3, D5317, 409). */
  EXCHANGE_RESTORE_REFUSED: 'order-ops.exchange-restore-refused',
  FOUND_PARCEL_RESTORE_REFUSED: 'order-ops.found-parcel-restore-refused',
  /** Both carts summed go over the quote bounds: a variant over `MAX_LINE_QUANTITY` or over `MAX_QUOTE_LINES` (422). */
  ORDER_MERGE_TOO_LARGE: 'order-ops.order-merge-too-large',
} as const;

/** What a cancel records when no reason is chosen: the store has none, or does not require one. */
export const NO_REASON_GIVEN = 'no-reason-given';

/** What an `order_event` row records: a status change, an edit, a comment or an assignment (D4103). */
export const ORDER_EVENT_KINDS = [
  'status',
  'edit',
  'comment',
  'assignment',
  'return',
  'exchange',
  'acceptance',
] as const;

/**
 * Comments one order may hold, deleted ones counted, so a scripted add/delete loop cannot grow its timeline without
 * bound (D4121).
 */
export const ORDER_COMMENT_MAX_PER_ORDER = 200;

/** Latest `assignment` rows the order detail lists (D4404). */
export const ORDER_DETAIL_ASSIGNMENT_HISTORY = 20;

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
  carrierSilenceDays: null,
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
export const PACK_UNITS_MISMATCH_METRIC = 'order_pack_units_mismatch_orders';
export const PACK_UNITS_CHECK_STORES = 100;
export const PACK_UNITS_FAILURES_NAMED = 100;
export const NIGHTLY_CHECK_FAILURE_MAX_LENGTH = 200;

/** The note a customer block's cancel records (D4705). */
export const BLOCK_CANCEL_NOTE = 'customer blocked';

/** Longest user agent a settings activity row keeps, as rbac's own rows. */
export const ACTIVITY_USER_AGENT_MAX_LENGTH = 512;

/** Width of the short word columns of `order_export_job` (status, format). */
export const EXPORT_WORD_MAX_LENGTH = 32;
/** Width of `order_export_job.errorCode`: a message id such as `order-ops.export-too-many-rows`. */
export const EXPORT_ERROR_CODE_MAX_LENGTH = 64;
/** A `queued` export untouched this long has lost its BullMQ job: the reconciler re-enqueues it (M3). */
export const EXPORT_REQUEUE_STALE_MS = 2 * 60_000;
/** A `running` export untouched this long is failed `STALLED` by the reconciler (M3). */
export const EXPORT_RUNNING_STALE_MS = 30 * 60_000;

/** The platform meter and tracer the order-ops signals live on (P3.S5a, D3418). */
export const ORDER_OPS_METER_NAME = 'cod-platform';

/** Order-ops' metrics (P4.S2): labels are low-cardinality words, never a business, store, order or phone. */
export const ORDER_OPS_METRICS = {
  LIST_DURATION: 'order_list_query_duration',
  EXPORT_DURATION: 'order_export_duration',
  EXPORT_JOBS: 'order_export_jobs_total',
  BULK_ACTIONS: 'order_bulk_actions_total',
  STANDINGS_FAILED: 'order_ops_standings_failed_total',
} as const;

/** The log event of a buyer-standings read that failed; the page then shows no standing (#525). */
export const ORDER_OPS_STANDINGS_FAILED_EVENT = 'order_ops.standings.failed';

/** Span names of the slow paths. */
export const ORDER_OPS_SPANS = { LIST: 'order-ops.list', EXPORT_WRITE: 'order-ops.export.write' } as const;

/** JSON log `event` names of the export (the bulk and list ones live beside their emitters). */
export const ORDER_EXPORT_EVENTS = {
  QUEUED: 'order-export.queued',
  DONE: 'order-export.done',
  FAILED: 'order-export.failed',
} as const;

/** Row-count bucket edges of a span's `rows` attribute: an exact count would fan the traces out. */
export const ORDER_EXPORT_ROW_BUCKETS = [100, 500, 5000, 20_000] as const;

/** Milliseconds in a second, for the duration histograms (`performance.now()` counts milliseconds). */
export const MS_PER_SECOND = 1000;
