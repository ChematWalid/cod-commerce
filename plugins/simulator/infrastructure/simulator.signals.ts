import { quietly } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import type { ChangedStudy, SimulatorSignals } from '../application/ports/simulator-signals.port';
import { SIMULATOR_METER_NAME, SIMULATOR_METRICS } from '../domain/constants';

const LOG_CONTEXT = 'Simulator';

export class OtelSimulatorSignals implements SimulatorSignals {
  private writes: Counter | undefined;

  changed({ change, businessId, studyId }: ChangedStudy): void {
    quietly(() => {
      this.writes ??= metrics.getMeter(SIMULATOR_METER_NAME).createCounter(SIMULATOR_METRICS.writes, {
        description: 'Product studies created, updated, copied or deleted',
      });
      this.writes.add(1, { action: change });
    });
    const event = change === 'delete' ? 'simulation.deleted' : 'simulation.saved';
    Logger.info(JSON.stringify({ event, action: change, businessId, studyId }), LOG_CONTEXT);
  }

  changeFailed({ change, businessId }: Omit<ChangedStudy, 'studyId'>, fault: unknown): void {
    const errorClass = fault instanceof Error ? fault.name : typeof fault;
    Logger.error(JSON.stringify({ event: 'simulation.fault', action: change, businessId, errorClass }), LOG_CONTEXT);
  }
}
