import { catchUpTask } from '@cod/plugin-platform-jobs';
import { Logger, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { DailySummary } from '../application/daily-summary.service';
import { DAILY_SUMMARY_SCHEDULE, DAILY_SUMMARY_TASK_ID, DAILY_SUMMARY_TIMEOUT_MS } from '../domain/constants';

/** Every 15 minutes UTC: sends the summary of each store whose local summary time has passed today (D4505). */
export const dailySummaryTask: ScheduledTask = catchUpTask({
  id: DAILY_SUMMARY_TASK_ID,
  schedule: DAILY_SUMMARY_SCHEDULE,
  description: 'Sends each store its daily held-orders summary after its local summary time',
  timeoutMs: DAILY_SUMMARY_TIMEOUT_MS,
  async run(injector, now) {
    return { ...(await injector.get(DailySummary).run(now)) };
  },
});

/** Registers {@link dailySummaryTask} once, replacing an earlier registration of the same id. */
export function configureDailySummary(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== DAILY_SUMMARY_TASK_ID),
    dailySummaryTask,
  ];
  return config;
}

/** Logs a store's failed summary with its ids, never the error's message (it may carry values). */
export function logSummaryFailure(storeId: string, businessId: string, error: unknown): void {
  const reason = error instanceof Error ? error.name : typeof error;
  Logger.error(
    `Daily spam summary failed for store ${storeId} of business ${businessId}: ${reason}`,
    'SpamDailySummary',
  );
}
