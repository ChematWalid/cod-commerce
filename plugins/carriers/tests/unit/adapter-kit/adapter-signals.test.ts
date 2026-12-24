import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADAPTER_PROBLEMS_METRIC } from '../../../domain/adapter-kit';
import { ADAPTER_OPERATIONS, ADAPTER_PROBLEMS } from '../../../domain/ports/adapter-signals.port';
import { adapterSignals, seedProblems } from '../../../infrastructure/adapter-kit/adapter.signals';

const PROBLEM = { system: 'yalidine', operation: 'create', problem: 'answer_unreadable', status: 400 } as const;

const added: [string, number, Attributes][] = [];
const lines: unknown[] = [];

beforeEach(() => {
  added.length = 0;
  lines.length = 0;
  vi.spyOn(Logger, 'warn').mockImplementation((line: string) => {
    lines.push(JSON.parse(line));
  });
  const createCounter = (name: string) => ({
    add: (value: number, labels: Attributes) => added.push([name, value, labels]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the adapter signals', () => {
  it('counts a problem once by system, operation and problem, and logs the status beside them', () => {
    // Act
    adapterSignals.problem(PROBLEM);

    // Assert
    const labels = { carrier_system: 'yalidine', operation: 'create', problem: 'answer_unreadable' };
    expect(added).toEqual([[ADAPTER_PROBLEMS_METRIC, 1, labels]]);
    expect(lines).toEqual([{ event: 'carriers.adapter.problem', ...PROBLEM }]);
  });

  it('never lets a throwing meter reach the caller, and still logs', () => {
    // Arrange
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new TypeError('meter broke');
    });

    // Act and assert
    expect(() => {
      adapterSignals.problem(PROBLEM);
      seedProblems('yalidine');
    }).not.toThrow();
    expect(lines).toHaveLength(1);
  });

  it('starts every series at 0, so the alert sees the first problem', () => {
    // Act
    seedProblems('yalidine');

    // Assert
    expect(added).toHaveLength(ADAPTER_OPERATIONS.length * ADAPTER_PROBLEMS.length);
    expect(added.every(([, value]) => value === 0)).toBe(true);
  });
});
