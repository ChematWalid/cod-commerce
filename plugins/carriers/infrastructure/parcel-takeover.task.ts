import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { ParcelTakeoverService } from '../application/parcel-takeover.service';

/** The id of {@link parcelTakeoverTask}. */
export const PARCEL_TAKEOVER_TASK_ID = 'carrier-parcel-takeover';
/** Every parcel of a run taking a whole call. */
const TIMEOUT_MS = 30 * 60_000;

/** Every five minutes: asks the carriers about the parcels they never confirmed (issue 662). */
export const parcelTakeoverTask: ScheduledTask = catchUpTask({
  id: PARCEL_TAKEOVER_TASK_ID,
  schedule: '*/5 * * * *',
  description: 'Asks each carrier about the parcels whose create got no answer',
  timeoutMs: TIMEOUT_MS,
  run: async (injector) => {
    await injector.get(ParcelTakeoverService).runDue();
  },
});

/** Registers {@link parcelTakeoverTask} once, replacing an earlier registration of the same id. */
export function configureParcelTakeover(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== PARCEL_TAKEOVER_TASK_ID),
    parcelTakeoverTask,
  ];
  return config;
}
