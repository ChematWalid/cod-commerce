import { type MeterProvider, metrics } from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OtelPackSignals } from '../../infrastructure/pack-signals';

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

  it('keeps a failing recorder away from the save', () => {
    // Arrange
    broken = true;

    // Act / Assert
    expect(() => {
      new OtelPackSignals().saved('saved');
    }).not.toThrow();
  });
});
