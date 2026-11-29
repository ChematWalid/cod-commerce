import { catchUpTask } from '@cod/plugin-platform-jobs';
import { RequestContextService, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { AbandonedCheckoutService } from '../application/abandoned-checkout.service';
import { ABANDONED_PURGE_SCHEDULE, ABANDONED_PURGE_TASK_ID, ABANDONED_PURGE_TIMEOUT_MS } from '../domain/constants';
import { asOperationContext } from '../domain/ports/operation-context.port';

/** Daily: deletes the abandoned checkouts last written more than 90 days ago, in every business (D3422). */
export const abandonedPurgeTask: ScheduledTask = catchUpTask({
  id: ABANDONED_PURGE_TASK_ID,
  schedule: ABANDONED_PURGE_SCHEDULE,
  description: 'Deletes abandoned checkouts older than 90 days',
  timeoutMs: ABANDONED_PURGE_TIMEOUT_MS,
  async run(injector, now) {
    const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
    return injector.get(AbandonedCheckoutService).purge(asOperationContext(ctx), now);
  },
});

/** Registers {@link abandonedPurgeTask} once, replacing an earlier registration of the same id. */
export function configureAbandonedPurge(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== ABANDONED_PURGE_TASK_ID),
    abandonedPurgeTask,
  ];
  return config;
}
