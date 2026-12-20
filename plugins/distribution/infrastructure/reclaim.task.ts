import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { ReclaimService } from '../application/reclaim.service';
import { RECLAIM_SCHEDULE, RECLAIM_TASK_ID, RECLAIM_TIMEOUT_MS } from '../domain/constants';

/** Every 5 minutes: hands stale `Pending` orders to another member, by working-hour minutes (D4415). */
export const reclaimTask: ScheduledTask = catchUpTask({
  id: RECLAIM_TASK_ID,
  schedule: RECLAIM_SCHEDULE,
  description: 'Hands orders nobody worked on for the reclaim time to another member, then flags them',
  timeoutMs: RECLAIM_TIMEOUT_MS,
  run: async (injector, now) => ({ ...(await injector.get(ReclaimService).run(now)) }),
});

/** Registers {@link reclaimTask} once, replacing an earlier registration of the same id. */
export function configureReclaim(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== RECLAIM_TASK_ID),
    reclaimTask,
  ];
  return config;
}
