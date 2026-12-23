import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { LateScanService } from '../application/late-scan.service';

const TASK_ID = 'late-parcel-scan';

/** Hourly: marks the parcels whose stage lasted too long. */
export const lateParcelTask: ScheduledTask = catchUpTask({
  id: TASK_ID,
  schedule: '0 * * * *',
  description: 'Marks parcels that stayed at one stage longer than its threshold',
  timeoutMs: 600_000,
  run: async (injector, now) => ({ ...(await injector.get(LateScanService).run(now)) }),
});

/** Registers {@link lateParcelTask} once, replacing an earlier registration of the same id. */
export function configureLateParcelScan(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== TASK_ID),
    lateParcelTask,
  ];
  return config;
}
