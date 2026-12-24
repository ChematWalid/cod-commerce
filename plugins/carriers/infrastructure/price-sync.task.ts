import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { PriceSyncService } from '../application/price-sync.service';

/** The id of {@link priceSyncTask}. */
export const PRICE_SYNC_TASK_ID = 'carrier-price-sync';
/** Past the run's own limit and one last account. */
const TIMEOUT_MS = 6 * 60_000;

/** Every minute: reads the carrier prices of the accounts that are due (P5.S4). */
export const priceSyncTask: ScheduledTask = catchUpTask({
  id: PRICE_SYNC_TASK_ID,
  schedule: '* * * * *',
  description: 'Reads the prices of the connected carriers whose sync is due',
  timeoutMs: TIMEOUT_MS,
  run: (injector) => injector.get(PriceSyncService).run(),
});

/** Registers {@link priceSyncTask} once, replacing an earlier registration of the same id. */
export function configurePriceSync(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== PRICE_SYNC_TASK_ID),
    priceSyncTask,
  ];
  return config;
}
