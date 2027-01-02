import { type Counter, metrics } from '@opentelemetry/api';
import { catchUpTask, quietly } from '@cod/plugin-platform-jobs';
import { describeFailure } from '@cod/shared';
import { Logger, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import {
  CONSISTENCY_CHECK_BATCH_SIZE,
  CONSISTENCY_CHECK_SCHEDULE,
  CONSISTENCY_CHECK_TASK_ID,
  CONSISTENCY_CHECK_TIMEOUT_MS,
  CONSISTENCY_DRIFT_LOG_MAX,
  CONSISTENCY_DRIFT_METRIC,
  CONSISTENCY_METER_NAME,
  NIGHTLY_CHECK_FAILURE_MAX_LENGTH,
} from '../domain/constants';
import { driftOf } from '../domain/drift';
import { ConsistencyCheckReader } from './consistency-check.reader';
import { checkPackUnits } from './pack-units.check';
import { PackUnitsReader } from './pack-units.reader';

const LOG_CONTEXT = 'OrderConsistencyCheck';
let counter: Counter | undefined;

/** Counts drifted orders on the platform meter; a no-op until an SDK is registered. Taken on first use. */
function countDrift(drifted: number): void {
  quietly(() => {
    counter ??= metrics.getMeter(CONSISTENCY_METER_NAME).createCounter(CONSISTENCY_DRIFT_METRIC, {
      description: 'Orders whose cod_order.status differs from the Vendure order state',
    });
    counter.add(drifted);
  });
}

export const startDriftCount = (): void => {
  countDrift(0);
};

/**
 * Scans every `cod_order` joined to its Vendure order in keyset pages, warns once per drifted order (ids and the two
 * state words, no personal data) for the first {@link CONSISTENCY_DRIFT_LOG_MAX}, then once with the total, and counts
 * them. shortcut: a full scan every night, upgrade to a per-business sample
 * once the table passes ~1M rows.
 * shortcut: compares the status only, never `order_counter` (the tab counts, which `DROP_COUNTER_SQL` can drift
 * silently); add a `GROUP BY` count comparison when a count mismatch is first reported.
 * @returns how many orders were scanned and how many drifted.
 */
export async function checkConsistency(
  reader: ConsistencyCheckReader,
  batchSize = CONSISTENCY_CHECK_BATCH_SIZE,
): Promise<{ scanned: number; drifted: number }> {
  let after = '0';
  let scanned = 0;
  let drifted = 0;
  for (;;) {
    const page = await reader.pairsAfter(after, batchSize);
    const last = page.at(-1);
    if (last === undefined) break;
    scanned += page.length;
    for (const row of driftOf(page)) {
      drifted += 1;
      if (drifted > CONSISTENCY_DRIFT_LOG_MAX) continue;
      Logger.warn(
        `Read model drift: business ${row.businessId} order ${row.orderId} cod_order=${row.codStatus} vendure=${row.vendureState}`,
        LOG_CONTEXT,
      );
    }
    after = last.id;
  }
  if (drifted > 0) {
    Logger.warn(
      `Read model drift: ${String(drifted)} orders, the first ${String(CONSISTENCY_DRIFT_LOG_MAX)} listed`,
      LOG_CONTEXT,
    );
  }
  countDrift(drifted);
  return { scanned, drifted };
}

const settled = async <T>(check: Promise<T>): Promise<PromiseSettledResult<T>> => {
  const [result] = await Promise.allSettled([check]);
  if (result.status === 'rejected') {
    const failure = describeFailure(result.reason, NIGHTLY_CHECK_FAILURE_MAX_LENGTH);
    Logger.error(JSON.stringify({ event: 'order_ops.nightly_check.failed', failure }), LOG_CONTEXT);
  }
  return result;
};

const valueOf = <T>(result: PromiseSettledResult<T>): T => {
  if (result.status === 'rejected') throw result.reason;
  return result.value;
};

/** Nightly: compares `cod_order.status` with the Vendure order state of every order, then the units in open orders' packs. */
export const consistencyCheckTask: ScheduledTask = catchUpTask({
  id: CONSISTENCY_CHECK_TASK_ID,
  schedule: CONSISTENCY_CHECK_SCHEDULE,
  description: 'Compares the cod_order read model with the Vendure order states',
  timeoutMs: CONSISTENCY_CHECK_TIMEOUT_MS,
  run: async (injector) => {
    const states = await settled(checkConsistency(injector.get(ConsistencyCheckReader)));
    const packs = await settled(checkPackUnits(injector.get(PackUnitsReader)));
    return { ...valueOf(states), ...valueOf(packs) };
  },
});

/** Registers {@link consistencyCheckTask} once, replacing an earlier registration of the same id. */
export function configureConsistencyCheck(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== CONSISTENCY_CHECK_TASK_ID),
    consistencyCheckTask,
  ];
  return config;
}
