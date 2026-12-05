import { SPAM_SETTINGS_DEFAULTS, type SpamLevel } from '@cod/shared';

/** How far back a device's submits, numbers and wilayas count (D4503): 24 hours, sliding. */
export const VELOCITY_WINDOW_MS = 86_400_000;

/** Valkey key part of a device's velocity sets: `{APP_ENV}:spam:velocity:{businessId}:{deviceKey}:{kind}` (D4503). */
export const VELOCITY_KEY_PART = 'spam:velocity';

/** Longest wait for Valkey before a submit is weighed without velocity (fail open, D4503). */
export const VELOCITY_VALKEY_TIMEOUT_MS = 250;

/** The protection level of a store that saved no spam settings (D4505). */
export const DEFAULT_SPAM_LEVEL: SpamLevel = SPAM_SETTINGS_DEFAULTS.level;

/** The daily summary's scheduled task id (D120 heartbeat). */
export const DAILY_SUMMARY_TASK_ID = 'spam-daily-summary';

/** Every 15 minutes UTC: a store's summary goes at the first run after its local `summaryTime`, a missed run is made up. */
export const DAILY_SUMMARY_SCHEDULE = '*/15 * * * *';

/** The task's timeout: under the 15-minute interval. */
export const DAILY_SUMMARY_TIMEOUT_MS = 600_000;

/** Active stores one summary page reads from tenancy's directory. */
export const SUMMARY_STORE_PAGE = 200;

/** How long the gate keeps a store's checked rules without a submit re-stamping them (D4615): bounds the cache. */
export const GATE_RULES_TTL_MS = 60_000;

/** The OTel meter the spam signals are counted on: the platform meter order-intake counts on too (D3418). */
export const SPAM_METER_NAME = 'cod-platform';

/** The tracer of the gate and release spans. */
export const SPAM_TRACER_NAME = 'cod-spam';

/**
 * The spam signals (issue 507) as OTLP instrument names; the Prometheus translation appends nothing to a name that
 * already ends in `_total` or `_seconds`. Labels are closed sets only: never a business, store, rule, hold, device or
 * phone.
 */
export const SPAM_METRICS = {
  gateDecisions: 'spam_gate_decisions_total',
  holdReasons: 'spam_hold_reasons_total',
  gateDuration: 'spam_gate_duration_seconds',
  ruleMatches: 'spam_rule_matches_total',
  rulesInvalidRows: 'spam_rules_invalid_rows_total',
  rulesUnavailable: 'spam_rules_unavailable_total',
  velocityUnavailable: 'spam_velocity_unavailable_total',
  backtests: 'spam_backtests_total',
  backtestDuration: 'spam_backtest_duration_seconds',
  releases: 'spam_hold_releases_total',
  summaryStores: 'spam_daily_summary_stores_total',
} as const;

/** Gate latency buckets in seconds: Postgres reads plus Valkey, which is cut at {@link VELOCITY_VALKEY_TIMEOUT_MS}. */
export const GATE_DURATION_BUCKETS_S = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5];

/** Backtest latency buckets in seconds: up to `sampleMax` recent orders read and judged. */
export const BACKTEST_DURATION_BUCKETS_S = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
