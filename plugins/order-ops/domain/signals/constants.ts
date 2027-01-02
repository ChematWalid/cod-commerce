import { ORDER_DB_CONFLICT_METRIC } from '@cod/shared';

/** The meter of the platform's business signals (D3418); order-ops shares it with the other plugins. */
export const ORDER_OPS_METER_NAME = 'cod-platform';

/** The tracer of the edit, placement, upsell and transition spans. */
export const ORDER_OPS_TRACER_NAME = 'cod-order-ops';

/**
 * The instruments of the order flows (issue 507, P4.S3 Task 13d), named as Prometheus stores them: counters end in
 * `_total`, durations in `_seconds`. `ops/alerts` and `ops/grafana` read these names. No label holds a business,
 * store, order, phone or variant id.
 */
export const ORDER_OPS_METRICS = {
  edits: 'order_ops_edits_total',
  reprices: 'order_ops_reprices_total',
  editDuration: 'order_ops_edit_duration_seconds',
  repriceDrift: 'order_ops_reprice_drift_dzd',
  upsellOptions: 'order_ops_upsell_options_total',
  upsellSwitches: 'order_ops_upsell_switches_total',
  manualDiscounts: 'order_ops_manual_discounts_total',
  merges: 'order_ops_merges_total',
  dashboardOrders: 'order_ops_dashboard_orders_total',
  placementDuration: 'order_ops_placement_duration_seconds',
  transitions: 'order_ops_transitions_total',
  confirms: 'order_ops_confirms_total',
  cancels: 'order_ops_cancels_total',
  restores: 'order_ops_restores_total',
  usesMoved: 'order_ops_order_uses_moved_total',
  restoresRefused: 'order_ops_restores_refused_total',
  preConfirm: 'order_ops_pre_confirm_total',
  actionDuration: 'order_ops_action_duration_seconds',
  dbConflicts: ORDER_DB_CONFLICT_METRIC,
} as const;

/** The spans of the slow or critical paths. */
export const ORDER_OPS_SPANS = {
  edit: 'order_ops.edit',
  editReprice: 'order_ops.edit.reprice',
  placement: 'order_ops.placement',
  offerOptions: 'order_ops.upsell.offer_options',
  merge: 'order_ops.merge',
  transition: 'order_ops.transition',
} as const;

/** Edit, placement and action latency buckets in seconds: an edit re-prices twice and writes Vendure. */
export const FLOW_DURATION_BUCKETS_S = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

/** Buckets of the absolute drift between an order's stored total and today's price, in DZD (0 is a clean order). */
export const DRIFT_BUCKETS_DZD = [0, 50, 100, 250, 500, 1000, 2500, 5000, 10_000];

/** The outcome label of a call that did what it was asked. */
export const OUTCOME_OK = 'ok';
/** The outcome label of a dashboard placement answered from an idempotency key's earlier order. */
export const OUTCOME_REPLAY = 'replay';
/** The outcome label of an edit whose `expectedTotal` no longer held. */
export const OUTCOME_STALE = 'stale_409';
export const NO_PRICE_TODAY = 'no_price_today';
/** The outcome label of an unexpected failure. */
export const OUTCOME_ERROR = 'error';
/** The prefix of a refusal's outcome label, followed by the domain error code. */
export const OUTCOME_REFUSED_PREFIX = 'refused:';

/** The kind label of an edit that was refused before it was read. */
export const EDIT_KIND_NONE = 'none';

/** The reason-group label of a cancel with no reason. */
export const CANCEL_GROUP_NONE = 'none';
/** The reason-group label of a cancel whose reason the merchant created or renamed. */
export const CANCEL_GROUP_CUSTOM = 'custom';
/** The reason-group label of the system cancel of an order merged into its twin (D4803). */
export const CANCEL_GROUP_MERGED = 'merged';
/**
 * The reason-group labels of the seven suggested cancel reasons, in the order of `SUGGESTED_CANCEL_REASONS`: the
 * suggested names are Arabic prose, so the label is this stable key.
 */
export const SEEDED_CANCEL_GROUPS = [
  'no_answer',
  'changed_mind',
  'delivery_price',
  'fake_order',
  'duplicate',
  'out_of_stock',
  'other',
] as const;
