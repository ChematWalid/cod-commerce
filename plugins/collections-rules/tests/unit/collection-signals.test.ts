import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { OtelCollectionSignals } from '../../infrastructure/collection-signals';

const added: { name: string; value: number; labels?: unknown }[] = [];
let broken = false;

beforeAll(() => {
  const instrument = (name: string) => {
    const push = (value: number, labels?: unknown) => {
      if (broken) throw new Error('exporter down');
      added.push({ name, value, labels });
    };
    return { add: push, record: push };
  };
  metrics.setGlobalMeterProvider({
    getMeter: () => ({ createCounter: instrument, createHistogram: instrument }),
  } as unknown as MeterProvider);
});

beforeEach(() => {
  added.length = 0;
  broken = false;
  vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
});

describe('OtelCollectionSignals', () => {
  it('counts each signal and times the reconcile', async () => {
    // Arrange
    const signals = new OtelCollectionSignals();

    // Act
    signals.membershipEvent('parked');
    signals.recomputed('failed', 'crs-1', 'Error');
    signals.versionCheck('failed');
    await expect(signals.recomputeStore(() => Promise.resolve(1))).resolves.toBe(1);

    // Assert
    expect(added.slice(0, 3)).toEqual([
      { name: 'collections_membership_events_total', value: 1, labels: { outcome: 'parked' } },
      { name: 'collections_recompute_total', value: 1, labels: { outcome: 'failed' } },
      { name: 'collections_version_checks_total', value: 1, labels: { outcome: 'failed' } },
    ]);
    expect(added[3]?.name).toBe('collections_recompute_duration_seconds');
  });

  it('starts every series at 0', () => {
    // Act
    new OtelCollectionSignals().onApplicationBootstrap();

    // Assert
    expect(added.every((point) => point.value === 0)).toBe(true);
    expect(added).toContainEqual({
      name: 'collections_version_checks_total',
      value: 0,
      labels: { outcome: 'failed' },
    });
  });

  it('keeps a failing recorder away from the work', async () => {
    // Arrange
    broken = true;
    const signals = new OtelCollectionSignals();

    // Act / Assert
    await expect(signals.recomputeStore(() => Promise.resolve(1))).resolves.toBe(1);
    expect(() => {
      signals.recomputed('done', 'crs-1');
    }).not.toThrow();
  });
});
