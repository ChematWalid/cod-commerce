import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { ParcelActionPurge } from '../application/parcel-action-purge.service';

const TASK_ID = 'parcel-action-purge';

/** Daily at 03:50 UTC: deletes the parcel actions that ended past their days (#638). */
export const parcelActionPurgeTask: ScheduledTask = catchUpTask({
  id: TASK_ID,
  schedule: '50 3 * * *',
  description: 'Deletes finished parcel requests past their days',
  timeoutMs: 600_000,
  run: (injector, now) => injector.get(ParcelActionPurge).run(now),
});

/** Registers {@link parcelActionPurgeTask} once, replacing an earlier registration of the same id. */
export function configureParcelActionPurge(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== TASK_ID),
    parcelActionPurgeTask,
  ];
  return config;
}
