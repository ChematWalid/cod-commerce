/** The metrics the ops dashboards and alert rules may reference, and how their names map onto Prometheus. */

/** How an OTLP instrument maps onto Prometheus: counters get `_total`, histograms three series. */
export type OtlpKind = 'gauge' | 'counter' | 'updown' | 'histogram';

/** Where an emitted metric comes from, so the test can prove it exists. */
export type MetricSource =
  | 'instrumentation-http'
  | 'runtime-node'
  | 'redis'
  | 'postgresql'
  | 'httpcheck'
  | 'order-intake'
  | 'spam'
  | 'order-ops'
  | 'order-db-conflict'
  | 'distribution'
  | 'customers'
  | 'platform-webhooks'
  | 'platform-outbox'
  | 'platform-jobs'
  | 'rate-limit'
  | 'rbac'
  | 'quote-token'
  | 'offers'
  | 'delivery-pricing'
  | 'auth'
  | 'tenancy'
  | 'carriers'
  | 'carriers-adapter-kit'
  | 'tracking'
  | 'returns'
  | 'inventory'
  | 'finance'
  | 'profit'
  | 'simulator'
  | 'storefront-api'
  | 'storefront'
  | 'platform-secrets'
  | 'catalog-import'
  | 'catalog-packs'
  | 'collections-rules';

/** One OTLP metric as its producer declares it. */
export interface OtlpMetric {
  readonly name: string;
  readonly unit: string;
  readonly kind: OtlpKind;
}

/** A metric emitted by a library or a collector receiver rather than by our own gauges. */
export interface ExternalMetric extends OtlpMetric {
  readonly source: MetricSource;
}

/**
 * The library and receiver metrics the dashboards read, with the unit and kind their producer declares
 * (`@opentelemetry/instrumentation-http` and `-runtime-node` through `@vendure/telemetry-plugin`; the redis,
 * postgresql and httpcheck receivers of `otel/collector.yaml`, collector-contrib 0.135 metadata).
 */
export const EXTERNAL_METRICS: readonly ExternalMetric[] = [
  { source: 'instrumentation-http', name: 'http.server.request.duration', unit: 's', kind: 'histogram' },
  { source: 'runtime-node', name: 'nodejs.eventloop.delay.p99', unit: 's', kind: 'gauge' },
  { source: 'runtime-node', name: 'v8js.memory.heap.used', unit: 'By', kind: 'gauge' },
  { source: 'redis', name: 'redis.memory.used', unit: 'By', kind: 'gauge' },
  { source: 'redis', name: 'redis.maxmemory', unit: 'By', kind: 'gauge' },
  { source: 'redis', name: 'redis.clients.connected', unit: '{client}', kind: 'updown' },
  { source: 'redis', name: 'redis.keyspace.hits', unit: '{hit}', kind: 'counter' },
  { source: 'redis', name: 'redis.keyspace.misses', unit: '{miss}', kind: 'counter' },
  { source: 'redis', name: 'redis.keys.evicted', unit: '{key}', kind: 'counter' },
  { source: 'postgresql', name: 'postgresql.backends', unit: '1', kind: 'updown' },
  { source: 'postgresql', name: 'postgresql.connection.max', unit: '{connections}', kind: 'gauge' },
  { source: 'postgresql', name: 'postgresql.commits', unit: '1', kind: 'counter' },
  { source: 'postgresql', name: 'postgresql.rollbacks', unit: '1', kind: 'counter' },
  { source: 'postgresql', name: 'postgresql.db_size', unit: 'By', kind: 'updown' },
  { source: 'httpcheck', name: 'httpcheck.status', unit: '1', kind: 'updown' },
  { source: 'httpcheck', name: 'httpcheck.error', unit: '{error}', kind: 'updown' },
  // Counters the order intake creates on the platform meter (plugins/order-intake/domain/visitor-constants.ts, #356).
  { source: 'order-intake', name: 'visitor_events_dropped_total', unit: '{event}', kind: 'counter' },
  { source: 'order-intake', name: 'orders_intake_total', unit: '', kind: 'counter' },
  { source: 'order-intake', name: 'order_intake_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'order-intake', name: 'pricing_quote_mismatch_total', unit: '', kind: 'counter' },
  { source: 'order-intake', name: 'intake_phase_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'order-intake', name: 'intake_spool_replay_total', unit: '', kind: 'counter' },
  { source: 'order-intake', name: 'abandoned_checkout_events_total', unit: '', kind: 'counter' },
  { source: 'order-intake', name: 'visitor_flush_total', unit: '', kind: 'counter' },
  { source: 'order-intake', name: 'pack_orders_total', unit: '', kind: 'counter' },
  // The order flows on the platform meter (plugins/order-ops/domain/signals/constants.ts `ORDER_OPS_METRICS`, issue 507)
  // and the nightly consistency counter (plugins/order-ops/domain/constants.ts).
  { source: 'order-ops', name: 'order_read_model_drift_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_pack_units_mismatch_orders', unit: '', kind: 'gauge' },
  { source: 'order-ops', name: 'order_ops_edits_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_reprices_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_edit_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'order-ops', name: 'order_ops_reprice_drift_dzd', unit: '', kind: 'histogram' },
  { source: 'order-ops', name: 'order_ops_upsell_options_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_upsell_switches_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_manual_discounts_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_merges_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_dashboard_orders_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_placement_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'order-ops', name: 'order_ops_transitions_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_confirms_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_cancels_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_restores_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_order_uses_moved_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_restores_refused_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_pre_confirm_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_action_duration_seconds', unit: 's', kind: 'histogram' },
  // Counted by order-intake and order-ops alike (packages/shared/src/orders/lock-conflict.ts, issue 607).
  { source: 'order-db-conflict', name: 'order_db_conflict_total', unit: '', kind: 'counter' },
  // The spam signals on the platform meter (plugins/spam/domain/constants.ts `SPAM_METRICS`, issue 507).
  { source: 'spam', name: 'spam_gate_decisions_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_hold_reasons_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_gate_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'spam', name: 'spam_rule_matches_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_rules_invalid_rows_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_rules_unavailable_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_velocity_unavailable_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_backtests_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_backtest_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'spam', name: 'spam_hold_releases_total', unit: '', kind: 'counter' },
  { source: 'spam', name: 'spam_daily_summary_stores_total', unit: '', kind: 'counter' },
  // The customers signals on the platform meter (plugins/customers/domain/constants.ts `CUSTOMERS_METRICS`, P4.S7).
  { source: 'customers', name: 'customers_projection_events_total', unit: '', kind: 'counter' },
  { source: 'customers', name: 'customers_block_total', unit: '', kind: 'counter' },
  { source: 'customers', name: 'customers_block_cancels_total', unit: '', kind: 'counter' },
  { source: 'customers', name: 'customers_rebuild_businesses_total', unit: '', kind: 'counter' },
  { source: 'customers', name: 'customers_rebuild_runs_total', unit: '', kind: 'counter' },
  // The orders list, export and bulk signals on the platform meter (plugins/order-ops/domain/constants.ts `ORDER_OPS_METRICS`, P4.S2).
  { source: 'order-ops', name: 'order_list_query_duration', unit: 's', kind: 'histogram' },
  { source: 'order-ops', name: 'order_export_duration', unit: 's', kind: 'histogram' },
  { source: 'order-ops', name: 'order_export_jobs_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_bulk_actions_total', unit: '', kind: 'counter' },
  { source: 'order-ops', name: 'order_ops_standings_failed_total', unit: '', kind: 'counter' },
  // The order distribution signals on the platform meter (plugins/distribution/domain/constants.ts `DISTRIBUTION_METRICS`, P4.S4).
  { source: 'distribution', name: 'distribution_assignments_total', unit: '', kind: 'counter' },
  { source: 'distribution', name: 'distribution_none_eligible_total', unit: '', kind: 'counter' },
  { source: 'distribution', name: 'distribution_member_skips_total', unit: '', kind: 'counter' },
  { source: 'distribution', name: 'distribution_assign_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'distribution', name: 'distribution_manual_items_total', unit: '', kind: 'counter' },
  { source: 'distribution', name: 'distribution_reclaims_total', unit: '', kind: 'counter' },
  { source: 'distribution', name: 'distribution_reclaim_run_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'distribution', name: 'distribution_settings_invalid_total', unit: '', kind: 'counter' },
  // The P1-P3 platform counters of the phase-end gap fixes (P4 phase-end S3-S7), all on the platform meter.
  { source: 'platform-webhooks', name: 'inbound_webhooks_total', unit: '', kind: 'counter' },
  { source: 'platform-webhooks', name: 'inbound_webhook_ack_seconds', unit: 's', kind: 'histogram' },
  { source: 'platform-webhooks', name: 'inbound_webhook_processing_total', unit: '', kind: 'counter' },
  { source: 'platform-webhooks', name: 'inbound_webhook_processing_seconds', unit: 's', kind: 'histogram' },
  { source: 'platform-webhooks', name: 'internal_only_rejections_total', unit: '', kind: 'counter' },
  { source: 'platform-outbox', name: 'outbox_deliveries_total', unit: '', kind: 'counter' },
  { source: 'platform-jobs', name: 'jobs_runs_total', unit: '', kind: 'counter' },
  { source: 'platform-jobs', name: 'job_run_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'platform-jobs', name: 'job_wait_seconds', unit: 's', kind: 'histogram' },
  { source: 'platform-jobs', name: 'scheduler_task_runs_total', unit: '', kind: 'counter' },
  { source: 'platform-jobs', name: 'scheduler_task_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'platform-jobs', name: 'breaker_state_changes_total', unit: '', kind: 'counter' },
  { source: 'platform-jobs', name: 'business_semaphore_denials_total', unit: '', kind: 'counter' },
  { source: 'storefront-api', name: 'storefront_client_issues_total', unit: '', kind: 'counter' },
  { source: 'storefront-api', name: 'storefront_cdn_purges_total', unit: '', kind: 'counter' },
  { source: 'storefront', name: 'storefront_request_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'storefront', name: 'storefront_cache_lookups_total', unit: '', kind: 'counter' },
  { source: 'platform-outbox', name: 'outbox_delivery_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'platform-outbox', name: 'outbox_delivery_lag_seconds', unit: 's', kind: 'histogram' },
  { source: 'platform-outbox', name: 'outbox_delivery_attempts', unit: '{attempt}', kind: 'histogram' },
  { source: 'platform-outbox', name: 'outbox_events_written_total', unit: '', kind: 'counter' },
  { source: 'platform-outbox', name: 'outbox_sweeper_requeued_total', unit: '', kind: 'counter' },
  { source: 'platform-jobs', name: 'job_reconciler_requeued_total', unit: '', kind: 'counter' },
  { source: 'platform-jobs', name: 'job_reconciler_exhausted_total', unit: '', kind: 'counter' },
  { source: 'rate-limit', name: 'rate_limit_decisions_total', unit: '', kind: 'counter' },
  { source: 'tenancy', name: 'tenancy_store_refusals_total', unit: '', kind: 'counter' },
  { source: 'tenancy', name: 'tenancy_store_archives_refused_total', unit: '', kind: 'counter' },
  { source: 'tenancy', name: 'tenancy_host_resolutions_total', unit: '', kind: 'counter' },
  { source: 'tenancy', name: 'tenancy_resolve_host_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'tenancy', name: 'tenancy_snowflake_lease_events_total', unit: '', kind: 'counter' },
  { source: 'tenancy', name: 'tenancy_host_invalidation_failures_total', unit: '', kind: 'counter' },
  { source: 'carriers', name: 'dispatch_attempts_total', unit: '', kind: 'counter' },
  { source: 'carriers', name: 'dispatch_preflight_failures_total', unit: '', kind: 'counter' },
  { source: 'carriers', name: 'carrier_accounts_changed_total', unit: '', kind: 'counter' },
  { source: 'carriers', name: 'parcel_actions_total', unit: '', kind: 'counter' },
  { source: 'carriers', name: 'carrier_price_syncs_total', unit: '', kind: 'counter' },
  { source: 'carriers', name: 'parcel_takeovers_total', unit: '', kind: 'counter' },
  { source: 'carriers', name: 'dispatch_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'carriers', name: 'carrier_call_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'delivery-pricing', name: 'delivery_pricing_stale_saves_total', unit: '', kind: 'counter' },
  { source: 'carriers-adapter-kit', name: 'carrier_adapter_problems_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcel_events_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcel_labels_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcels_flagged_late_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcel_ends_from_history_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcel_ends_corrected_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcels_lost_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcel_orders_not_reopened_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'carrier_polls_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'carrier_polled_parcels_total', unit: '', kind: 'counter' },
  { source: 'tracking', name: 'parcel_apply_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'tracking', name: 'parcel_label_render_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'returns', name: 'returns_processed_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'return_units_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'exchanges_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'returns_opened_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'returns_exchange_conflicts_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'returns_reversed_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'return_stock_failures_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'returns_acceptances_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'returns_arrived_first_total', unit: '', kind: 'counter' },
  { source: 'returns', name: 'return_process_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'inventory', name: 'stock_movements_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'stock_transfers_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'packaging_low_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'inventory_hold_mismatch_items', unit: '', kind: 'gauge' },
  { source: 'inventory', name: 'sold_out_changed_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'stock_option_moves_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'inventory_removals_blocked_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'inventory_options_renamed_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'inventory_count_answers_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'stock_sheet_rows_total', unit: '', kind: 'counter' },
  { source: 'inventory', name: 'stock_sheet_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'carriers', name: 'dispatch_location_short_total', unit: '', kind: 'counter' },
  { source: 'finance', name: 'finance_ledger_entries_total', unit: '', kind: 'counter' },
  { source: 'finance', name: 'finance_events_total', unit: '', kind: 'counter' },
  { source: 'finance', name: 'finance_collections_total', unit: '', kind: 'counter' },
  { source: 'finance', name: 'finance_due_entries_total', unit: '', kind: 'counter' },
  { source: 'finance', name: 'finance_expenses_booked_total', unit: '', kind: 'counter' },
  { source: 'finance', name: 'finance_corrections_total', unit: '', kind: 'counter' },
  { source: 'finance', name: 'carrier_collection_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'profit', name: 'profit_reports_total', unit: '', kind: 'counter' },
  { source: 'profit', name: 'profit_report_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'simulator', name: 'cod_simulation_writes_total', unit: '', kind: 'counter' },
  { source: 'auth', name: 'auth_logins_total', unit: '', kind: 'counter' },
  { source: 'auth', name: 'auth_registrations_total', unit: '', kind: 'counter' },
  { source: 'auth', name: 'auth_oauth_total', unit: '', kind: 'counter' },
  { source: 'auth', name: 'auth_email_deliveries_total', unit: '', kind: 'counter' },
  { source: 'auth', name: 'turnstile_verifications_total', unit: '', kind: 'counter' },
  { source: 'rate-limit', name: 'rate_limit_failopen_total', unit: '', kind: 'counter' },
  // The CSRF guard's refusals on the platform meter (plugins/rbac/domain/constants.ts, D4981).
  { source: 'rbac', name: 'api_json_required_refused_total', unit: '', kind: 'counter' },
  // Quoting (#552): token checks (shared constant), offers, the fee table and the public cart quote.
  { source: 'quote-token', name: 'quote_token_verifications_total', unit: '', kind: 'counter' },
  { source: 'offers', name: 'offer_code_attempts_total', unit: '', kind: 'counter' },
  { source: 'offers', name: 'offer_limit_hits_total', unit: '', kind: 'counter' },
  { source: 'offers', name: 'pack_lines_priced_total', unit: '', kind: 'counter' },
  { source: 'offers', name: 'quote_signing_key_info', unit: '', kind: 'gauge' },
  { source: 'delivery-pricing', name: 'delivery_quote_unresolved_total', unit: '', kind: 'counter' },
  { source: 'storefront-api', name: 'cart_quotes_total', unit: '', kind: 'counter' },
  // The catalog family's signals on the platform meter (issue 551).
  { source: 'platform-secrets', name: 'tenant_secret_operations_total', unit: '', kind: 'counter' },
  { source: 'platform-secrets', name: 'tenant_secret_unreadable_total', unit: '', kind: 'counter' },
  { source: 'platform-secrets', name: 'kek_rewrap_total', unit: '', kind: 'counter' },
  { source: 'platform-secrets', name: 'kek_rewrap_pending', unit: '', kind: 'gauge' },
  { source: 'catalog-import', name: 'catalog_import_jobs_total', unit: '', kind: 'counter' },
  { source: 'catalog-import', name: 'catalog_import_rows_total', unit: '', kind: 'counter' },
  { source: 'catalog-import', name: 'catalog_import_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'catalog-packs', name: 'catalog_pack_saves_total', unit: '', kind: 'counter' },
  { source: 'collections-rules', name: 'collections_membership_events_total', unit: '', kind: 'counter' },
  { source: 'collections-rules', name: 'collections_recompute_total', unit: '', kind: 'counter' },
  { source: 'collections-rules', name: 'collections_recompute_duration_seconds', unit: 's', kind: 'histogram' },
  { source: 'collections-rules', name: 'collections_version_checks_total', unit: '', kind: 'counter' },
];

/** OTLP units the Prometheus translation spells out; `{…}` annotations are dropped. */
const UNIT_WORDS: Readonly<Record<string, string>> = { s: 'seconds', ms: 'milliseconds', By: 'bytes' };

const unitSuffixOf = (metric: OtlpMetric): string => {
  if (metric.unit === '1') return metric.kind === 'gauge' ? 'ratio' : '';
  return UNIT_WORDS[metric.unit] ?? '';
};

/**
 * The Prometheus name of an OTLP metric, as the OTLP → Prometheus translation with suffixes builds it: invalid
 * characters become `_`, the unit word is appended unless the name already has it, and a monotonic counter ends
 * in `_total`.
 */
export function prometheusNameOf(metric: OtlpMetric): string {
  const tokens = metric.name.split(/[^a-zA-Z0-9:]+/).filter((token) => token !== '' && token !== 'total');
  const unit = unitSuffixOf(metric);
  if (unit !== '' && !tokens.includes(unit)) tokens.push(unit);
  if (metric.kind === 'counter') tokens.push('total');
  return tokens.join('_');
}

/** Every Prometheus series name an OTLP metric produces (a histogram's `_bucket`, `_count` and `_sum`). */
export function prometheusSeriesOf(metric: OtlpMetric): string[] {
  const name = prometheusNameOf(metric);
  return metric.kind === 'histogram' ? [`${name}_bucket`, `${name}_count`, `${name}_sum`] : [name];
}
