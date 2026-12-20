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
export const DAYS_PER_WEEK = 7;
