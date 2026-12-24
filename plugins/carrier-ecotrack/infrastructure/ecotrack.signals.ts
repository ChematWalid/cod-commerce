import { quietly } from '@cod/plugin-platform-jobs';
import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { METER_NAME, PROBLEMS_METRIC } from '../domain/constants';
import { ADAPTER_PROBLEMS, OPERATIONS, type EcotrackSignals } from '../domain/ports/signals.port';

const LOG_CONTEXT = 'CarrierEcotrack';

const problems = (): Counter =>
  metrics.getMeter(METER_NAME).createCounter(PROBLEMS_METRIC, {
    description: 'Carrier answers, places and prices an adapter could not use, by system, operation and problem',
  });

/** Starts the series of `system` at 0: one that first appears at 1 has no `increase()` for the alert to see. */
export function seedProblems(system: string): void {
  quietly(() => {
    for (const operation of OPERATIONS)
      for (const problem of ADAPTER_PROBLEMS) problems().add(0, { carrier_system: system, operation, problem });
  });
}

/** The adapter's signals: a counter with closed labels, and a JSON line with the same codes and the HTTP status. */
export const ecotrackSignals: EcotrackSignals = {
  problem: ({ system, operation, problem, status }) => {
    quietly(() => {
      problems().add(1, { carrier_system: system, operation, problem });
    });
    quietly(() => {
      const event = 'carrier_ecotrack.problem';
      Logger.warn(JSON.stringify({ event, system, operation, problem, status }), LOG_CONTEXT);
    });
  },
};
