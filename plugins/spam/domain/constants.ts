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
