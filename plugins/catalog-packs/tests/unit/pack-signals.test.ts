import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { OtelPackSignals } from '../../infrastructure/pack-signals';
import { SCOPE_A } from '../fakes/pack-world';

const added: { value: number; labels: unknown }[] = [];
let broken = false;

beforeAll(() => {
  const add = (value: number, labels: unknown) => {
    if (broken) throw new Error('exporter down');
    added.push({ value, labels });
  };
  metrics.setGlobalMeterProvider({ getMeter: () => ({ createCounter: () => ({ add }) }) } as unknown as MeterProvider);
});

beforeEach(() => {
  added.length = 0;
  broken = false;
});

describe('OtelPackSignals', () => {
  it('starts every series at 0 and counts a save by outcome', () => {
    // Arrange
    const signals = new OtelPackSignals();

    // Act
    signals.onApplicationBootstrap();
    signals.saved('refused');

    // Assert
    expect(added.slice(0, 3).map((point) => point.value)).toEqual([0, 0, 0]);
    expect(added[3]).toEqual({ value: 1, labels: { outcome: 'refused' } });
  });

  it('logs a pack that went off sale by ids only', () => {
    const log = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    new OtelPackSignals().unavailable(SCOPE_A, '20');
    const [line] = log.mock.calls[0] ?? [];
    log.mockRestore();

    expect(JSON.parse(String(line))).toEqual({
      event: 'pack.unavailable',
      businessId: '1001',
      storeId: '2001',
      productId: '20',
    });
  });

  it('keeps a failing recorder away from the save', () => {
    // Arrange
    broken = true;

    // Act / Assert
    expect(() => {
      new OtelPackSignals().saved('saved');
    }).not.toThrow();
  });
});
