import { quietly } from '@cod/plugin-platform-jobs';
import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { ADAPTER_PROBLEMS_METRIC } from '../../domain/adapter-kit';
import { CARRIERS_METER_NAME } from '../../domain/constants';
import { ADAPTER_OPERATIONS, ADAPTER_PROBLEMS, type AdapterSignals } from '../../domain/ports/adapter-signals.port';

const LOG_CONTEXT = 'CarrierAdapter';

const problems = (): Counter =>
  metrics.getMeter(CARRIERS_METER_NAME).createCounter(ADAPTER_PROBLEMS_METRIC, {
    description: 'Carrier answers, places and prices an adapter could not use, by system, operation and problem',
  });

/** Starts the series of `system` at 0: one that first appears at 1 has no `increase()` for the alert to see. */
export function seedProblems(system: string): void {
  quietly(() => {
    for (const operation of ADAPTER_OPERATIONS)
      for (const problem of ADAPTER_PROBLEMS) problems().add(0, { carrier_system: system, operation, problem });
  });
}

/** Every adapter's signals: a counter with closed labels, and a JSON line with the same codes and the HTTP status. */
export const adapterSignals: AdapterSignals = {
  problem: ({ system, operation, problem, status }) => {
    quietly(() => {
      problems().add(1, { carrier_system: system, operation, problem });
    });
    quietly(() => {
      const event = 'carriers.adapter.problem';
      Logger.warn(JSON.stringify({ event, system, operation, problem, status }), LOG_CONTEXT);
    });
  },
};
