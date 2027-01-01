import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudyChange } from '../../application/ports/study-activity.port';
import { SIMULATOR_METRICS } from '../../domain/constants';
import { OtelSimulatorSignals } from '../../infrastructure/simulator.signals';

const businessId = toBusinessId('9101');
const studyId = '7300000000000000123';
const EVERY_CHANGE: readonly StudyChange[] = ['create', 'update', 'duplicate', 'delete'];

const counted: [string, number, Attributes][] = [];
const logged: Record<string, unknown>[] = [];

beforeEach(() => {
  counted.length = 0;
  logged.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, labels: Attributes) => counted.push([name, value, labels]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  for (const level of ['info', 'error'] as const) {
    vi.spyOn(Logger, level).mockImplementation((line: string) => {
      logged.push({ level, ...(JSON.parse(line) as object) });
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the simulator signals', () => {
  it('count every change by its action alone, and log its ids', () => {
    const signals = new OtelSimulatorSignals();

    for (const change of EVERY_CHANGE) signals.changed({ change, businessId, studyId });

    expect(counted).toEqual(EVERY_CHANGE.map((action) => [SIMULATOR_METRICS.writes, 1, { action }]));
    expect(logged).toEqual([
      { level: 'info', event: 'simulation.saved', action: 'create', businessId, studyId },
      { level: 'info', event: 'simulation.saved', action: 'update', businessId, studyId },
      { level: 'info', event: 'simulation.saved', action: 'duplicate', businessId, studyId },
      { level: 'info', event: 'simulation.deleted', action: 'delete', businessId, studyId },
    ]);
  });

  it('log a fault by its class, never its text, and count nothing', () => {
    new OtelSimulatorSignals().changeFailed({ change: 'create', businessId }, new TypeError('Desk lamp'));

    expect(logged).toEqual([
      { level: 'error', event: 'simulation.fault', action: 'create', businessId, errorClass: 'TypeError' },
    ]);
    expect(counted).toEqual([]);
  });

  it('never let a failing meter reach the caller', () => {
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new Error('meter down');
    });

    expect(() => {
      new OtelSimulatorSignals().changed({ change: 'create', businessId, studyId });
    }).not.toThrow();
  });
});
