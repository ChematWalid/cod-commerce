import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { OverdueDispatches } from '../application/overdue-dispatches.service';
import { ParcelTakeoverService } from '../application/parcel-takeover.service';

/** The id of {@link parcelTakeoverTask}. */
export const PARCEL_TAKEOVER_TASK_ID = 'carrier-parcel-takeover';
/** Every parcel of a run taking a whole call. */
const TIMEOUT_MS = 30 * 60_000;

export const parcelTakeoverTask: ScheduledTask = catchUpTask({
  id: PARCEL_TAKEOVER_TASK_ID,
  schedule: '*/5 * * * *',
  description: 'Ends the dispatches that waited too long, then asks each carrier about the parcels it never confirmed',
  timeoutMs: TIMEOUT_MS,
  run: async (injector) => {
    const { ended } = await injector.get(OverdueDispatches).endAll();
    return { ended, ...(await injector.get(ParcelTakeoverService).runDue()) };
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
