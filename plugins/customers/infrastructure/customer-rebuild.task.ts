import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { TenantScope } from '@cod/shared';
import { Logger, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { CustomerProjection } from '../application/customer-projection.service';
import {
  CUSTOMER_REBUILD_BUDGET_MS,
  CUSTOMER_REBUILD_SCHEDULE,
  CUSTOMER_REBUILD_TASK_ID,
  CUSTOMER_REBUILD_TIMEOUT_MS,
  CUSTOMERS_LOG_EVENTS,
} from '../domain/constants';

const LOG_CONTEXT = 'CustomerRebuild';

/**
 * Nightly: recounts every buyer of every business from its orders and re-reads its ban (D4701). It is the backfill of
 * the orders placed before customers shipped and the reconcile of what no event names (an edited contact phone).
 * Recounting is idempotent, so a late or repeated run is safe. It stops at its time budget and resumes after the
 * last finished business the next night.
 */
export const customerRebuildTask: ScheduledTask = catchUpTask({
  id: CUSTOMER_REBUILD_TASK_ID,
  schedule: CUSTOMER_REBUILD_SCHEDULE,
  description: 'Recounts every customer of every business from its orders and bans',
  timeoutMs: CUSTOMER_REBUILD_TIMEOUT_MS,
  async run(injector) {
    const { stopped, ...counts } = await injector.get(CustomerProjection).rebuildAll(CUSTOMER_REBUILD_BUDGET_MS);
    Logger.info(JSON.stringify({ event: CUSTOMERS_LOG_EVENTS.rebuildDone, ...counts, stopped }), LOG_CONTEXT);
    return { ...counts, stopped: Number(stopped) };
  },
});

/** Registers {@link customerRebuildTask} once, replacing an earlier registration of the same id. */
export function configureCustomerRebuild(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== CUSTOMER_REBUILD_TASK_ID),
    customerRebuildTask,
  ];
  return config;
}

/**
 * Logs a business whose rebuild failed with its id and how many phones it skipped (0 when the whole walk failed),
 * never the error's message (it may carry values).
 */
export function logRebuildFailure(scope: TenantScope, error: unknown, failedPhones: number): void {
  const errorClass = error instanceof Error ? error.name : typeof error;
  Logger.error(
    JSON.stringify({
      event: CUSTOMERS_LOG_EVENTS.rebuildFailed,
      businessId: scope.businessId,
      errorClass,
      failedPhones,
    }),
    LOG_CONTEXT,
  );
}
