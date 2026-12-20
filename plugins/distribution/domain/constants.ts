/** Why an automatic pick passed over a member (D4420 `distribution.member_skips` labels, a closed set). */
export const MEMBER_SKIP_REASONS = ['inactive', 'paused', 'no-order-access', 'at-limit'] as const;
/** One of the {@link MEMBER_SKIP_REASONS}. */
export type MemberSkipReason = (typeof MEMBER_SKIP_REASONS)[number];

/** How far back the reclaim clock looks for working minutes (D4414); the settings PUT keeps reclaim within a week. */
export const CLOCK_LOOKBACK_DAYS = 14;

export const MS_PER_SECOND = 1000;
export const MS_PER_MINUTE = 60 * MS_PER_SECOND;
export const MINUTES_PER_DAY = 1440;
export const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE;

/** The stable codes of distribution's refusals (D4417); each API surface maps them, never their messages. */
export const DISTRIBUTION_ERROR_CODES = {
  /** A body the shared schema refuses (422). */
  INVALID_INPUT: 'distribution.invalid-input',
  /** `reclaimMinutes` above the week's working minutes (D4405, m6; 422). */
  RECLAIM_EXCEEDS_WEEK: 'distribution.reclaim-exceeds-week',
  /** No rule of the business has this id: another business's and unknown alike (404). */
  RULE_NOT_FOUND: 'distribution.assignment-rule-not-found',
  /** The business already has the most rules `limits.json` allows (409). */
  RULE_LIMIT: 'distribution.assignment-rule-limit',
  /** A reorder whose ids are not exactly the business's rule ids (422). */
  RULE_ORDER_MISMATCH: 'distribution.assignment-rule-order-mismatch',
  /** A rule target who is not an active member of the business with an administrator (422). */
  TARGET_UNKNOWN: 'distribution.assignment-target-unknown',
  /** A rule store the caller's business does not hold (422). */
  STORE_UNKNOWN: 'distribution.assignment-store-unknown',
  /** A manual assignee who is not an active member of the business with an administrator (D4416; 422). */
  ASSIGNEE_NOT_ELIGIBLE: 'distribution.assignee-not-eligible',
  /** The stored settings no longer parse (a limit tightened since the save); a save replaces them (409). */
  SETTINGS_INVALID: 'distribution.assignment-settings-invalid',
} as const;
/** One of the {@link DISTRIBUTION_ERROR_CODES}. */
export type DistributionErrorCode = (typeof DISTRIBUTION_ERROR_CODES)[keyof typeof DISTRIBUTION_ERROR_CODES];

/** The reclaim's scheduled task id (D4415; D120 heartbeat, alert `DistributionReclaimStalled`). */
export const RECLAIM_TASK_ID = 'distribution-reclaim';
/** Every 5 minutes UTC; a missed run is made up by the next, the clock is recomputed from the data. */
export const RECLAIM_SCHEDULE = '*/5 * * * *';
/** The task's timeout: under the 5-minute interval. */
export const RECLAIM_TIMEOUT_MS = 240_000;
/** The most stale orders one business hands back per run; the rest wait for the next run (oldest first). */
export const RECLAIM_BATCH_SIZE = 200;
/** Businesses one page reads from tenancy's directory (its own cap, `MAX_BUSINESS_PAGE_SIZE`). */
export const RECLAIM_BUSINESS_PAGE = 500;

/** The longest user agent an activity row keeps (order-ops' cap, D4113). */
export const ACTIVITY_USER_AGENT_MAX_LENGTH = 512;
