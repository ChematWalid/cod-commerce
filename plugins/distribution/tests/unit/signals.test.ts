import type { Attributes, Meter } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DISTRIBUTION_METRICS as M } from '../../domain/constants';
import { OtelDistributionSignals } from '../../infrastructure/metrics/otel-distribution-signals';

interface Recorded {
  readonly name: string;
  readonly value: number;
  readonly attributes: Attributes;
}

/** The real signals on an in-memory meter; `recorded` keeps every value in order. */
function recordingSignals(): { signals: OtelDistributionSignals; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const instrument = (name: string) => {
    const push = (value: number, attributes: Attributes = {}): void => {
      recorded.push({ name, value, attributes });
    };
    return { add: push, record: push };
  };
  const meter = { createCounter: instrument, createHistogram: instrument } as unknown as Meter;
  return { signals: new OtelDistributionSignals(() => meter), recorded };
}

const countsOf = (recorded: readonly Recorded[], name: string): [Attributes, number][] =>
  recorded.filter((entry) => entry.name === name).map(({ attributes, value }) => [attributes, value]);

const linesOf = (spy: { mock: { calls: unknown[][] } }): Record<string, unknown>[] =>
  spy.mock.calls.map(([line]) => JSON.parse(line as string) as Record<string, unknown>);

const quietLogger = () => ({
  info: vi.spyOn(Logger, 'info').mockImplementation(() => undefined),
  warn: vi.spyOn(Logger, 'warn').mockImplementation(() => undefined),
  error: vi.spyOn(Logger, 'error').mockImplementation(() => undefined),
});

describe('distribution signals (D4420)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts an automatic assignment by kind, reason and mode, and records the time to assign', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    quietLogger();

    // Act
    signals.assigned({ how: 'auto', reason: 'rule', mode: 'evenly', skips: [], seconds: 1.5 });

    // Assert
    expect(countsOf(recorded, M.assignments)).toEqual([[{ kind: 'auto', reason: 'rule', mode: 'evenly' }, 1]]);
    expect(countsOf(recorded, M.assignDuration)).toEqual([[{}, 1.5]]);
  });

  it('counts the members a pick passed over once per reason, and a pick with nobody left', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    quietLogger();

    // Act
    signals.assigned({
      how: 'auto',
      reason: 'evenly',
      mode: 'evenly',
      skips: ['paused', 'paused', 'at-limit'],
      seconds: 0,
    });
    signals.unassignedLeft({ mode: 'in-turn', skips: ['inactive'] });

    // Assert
    expect(countsOf(recorded, M.memberSkips)).toEqual([
      [{ reason: 'paused' }, 2],
      [{ reason: 'at-limit' }, 1],
      [{ reason: 'inactive' }, 1],
    ]);
    expect(countsOf(recorded, M.noneEligible)).toEqual([[{ mode: 'in-turn' }, 1]]);
  });

  it('counts each manual item by outcome, and an assigned one as a manual assignment', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.itemEnded({ outcome: 'assigned', reason: 'manual' });
    signals.itemEnded({ outcome: 'assigned', reason: 'unassigned' });
    signals.itemEnded({ outcome: 'refused', reason: 'manual' });
    quietLogger();
    signals.assignFailed({ orderId: '5', error: 'Error' });

    // Assert
    expect(countsOf(recorded, M.manualItems).map(([labels]) => labels['outcome'])).toEqual([
      'assigned',
      'assigned',
      'refused',
      'failed',
    ]);
    expect(countsOf(recorded, M.assignments)).toEqual([
      [{ kind: 'manual', reason: 'manual' }, 1],
      [{ kind: 'manual', reason: 'unassigned' }, 1],
    ]);
  });

  it('counts reclaims by outcome, a flagged one as flagged only, and a failure', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    quietLogger();

    // Act
    signals.reclaimed({ outcome: 'moved' });
    signals.reclaimed({ outcome: 'kept' });
    signals.reclaimed({ outcome: 'skipped' });
    signals.flagged({ codOrderId: '5', storeId: '1', hops: 3 });
    signals.reclaimFailed({ businessId: '9', codOrderId: null, error: new TypeError('x') });

    // Assert
    expect(countsOf(recorded, M.reclaims).map(([labels]) => labels['outcome'])).toEqual([
      'moved',
      'kept',
      'skipped',
      'flagged',
      'failed',
    ]);
  });

  it('counts an order left unassigned for settings that no longer parse', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.settingsInvalid();

    // Assert
    expect(countsOf(recorded, M.settingsInvalid)).toEqual([[{}, 1]]);
  });

  it('times a reclaim run and returns its result, also when it throws', async () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    const totals = await signals.running(() => Promise.resolve({ moved: 1 }));
    await expect(signals.running(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');

    // Assert
    expect(totals).toEqual({ moved: 1 });
    expect(countsOf(recorded, M.reclaimRunDuration)).toHaveLength(2);
  });

  it('passes a pick and a manual assign through their spans unchanged', async () => {
    // Arrange
    const { signals } = recordingSignals();

    // Act and assert
    await expect(signals.picking(() => Promise.resolve('picked'))).resolves.toBe('picked');
    await expect(signals.assigning(() => Promise.resolve('assigned'))).resolves.toBe('assigned');
  });

  it('never lets a throwing meter reach the caller; it logs the error class', () => {
    // Arrange
    const meter = {
      createCounter: () => {
        throw new TypeError('meter broke');
      },
    } as unknown as Meter;
    const { warn } = quietLogger();

    // Act
    new OtelDistributionSignals(() => meter).reclaimed({ outcome: 'moved' });

    // Assert
    expect(linesOf(warn)).toEqual([{ event: 'distribution.signals.failed', errorClass: 'TypeError' }]);
  });

  it('logs lines with an event name and codes, no member, name or phone', () => {
    // Arrange
    const { signals } = recordingSignals();
    const { info, warn, error } = quietLogger();

    // Act
    signals.assigned({ how: 'auto', reason: 'rule', mode: 'evenly', skips: ['paused'], seconds: 1 });
    signals.unassignedLeft({ mode: 'evenly', skips: ['paused', 'paused'] });
    signals.flagged({ codOrderId: '5', storeId: '1', hops: 3 });
    signals.reclaimFailed({ businessId: '9', codOrderId: '5', error: new TypeError('0555 12 34 56') });

    // Assert
    expect(linesOf(info)).toEqual([
      { event: 'distribution.assigned', how: 'auto', reason: 'rule', mode: 'evenly' },
      { event: 'distribution.unassigned-left', mode: 'evenly', skips: { paused: 2 } },
    ]);
    expect(linesOf(warn)).toEqual([{ event: 'distribution.flagged', codOrderId: '5', storeId: '1', hops: 3 }]);
    expect(linesOf(error)).toEqual([
      { event: 'distribution.reclaim.failed', businessId: '9', codOrderId: '5', errorClass: 'TypeError', code: null },
    ]);
  });
});
