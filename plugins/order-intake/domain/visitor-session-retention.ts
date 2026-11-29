import {
  VISITOR_FLUSH_BATCH,
  VISITOR_FLUSH_MAX_BATCHES,
  VISITOR_SESSION_PURGE_BATCH_ASSUMED_MS,
  VISITOR_SESSION_PURGE_BATCH_SIZE,
  VISITOR_SESSION_PURGE_BUDGET_MS,
  VISITOR_SESSION_PURGE_INTERVAL_MINUTES,
} from './visitor-constants';

/*
 * Whether the `visitor_session` retention keeps up (#355): the purge must be able to delete, every day, at least as
 * many rows as the flush can create, or expired sessions pile up behind it. `visitor_session` is not partitioned (its
 * unique key is per device and an upsert would move rows between `lastSeenAt` partitions), so retention is batched
 * deletes, sized here from the configuration.
 */

const MINUTES_PER_DAY = 1440;

/** Flush runs per minute: one every 30 seconds (`VISITOR_FLUSH_SCHEDULE`). */
const FLUSH_RUNS_PER_MINUTE = 2;

/** Session purge runs a day at the configured interval. */
export const visitorSessionPurgeRunsPerDay = (): number => MINUTES_PER_DAY / VISITOR_SESSION_PURGE_INTERVAL_MINUTES;

/** Rows the session purge can delete a day, with every statement taking the assumed worst time. */
export function visitorSessionPurgeCapacityPerDay(): number {
  const batchesPerRun = Math.floor(VISITOR_SESSION_PURGE_BUDGET_MS / VISITOR_SESSION_PURGE_BATCH_ASSUMED_MS);
  return visitorSessionPurgeRunsPerDay() * batchesPerRun * VISITOR_SESSION_PURGE_BATCH_SIZE;
}

/**
 * The most `visitor_session` rows a day can create: one per page view, capped by the platform bucket
 * (`platformPageViewsPerMinute`) and by what the flush drains.
 */
export function visitorSessionInflowCeilingPerDay(platformPageViewsPerMinute: number): number {
  const drainedPerMinute = VISITOR_FLUSH_MAX_BATCHES * VISITOR_FLUSH_BATCH * FLUSH_RUNS_PER_MINUTE;
  return Math.min(platformPageViewsPerMinute, drainedPerMinute) * MINUTES_PER_DAY;
}
