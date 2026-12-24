import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { PollTickService } from '../../application/poll-tick.service';

const TASK_ID = 'carrier-poll-tick';

/** Every five minutes: starts the poll of each account whose carrier sends no webhooks (ADR 0013). */
export const carrierPollTickTask: ScheduledTask = catchUpTask({
  id: TASK_ID,
  schedule: '*/5 * * * *',
  description: 'Asks the carriers that are polled where their parcels are',
  timeoutMs: 120_000,
  run: (injector, now) => injector.get(PollTickService).run(now),
});

/** Registers {@link carrierPollTickTask} once, replacing an earlier registration of the same id. */
export function configureCarrierPolling(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== TASK_ID),
    carrierPollTickTask,
  ];
  return config;
}
