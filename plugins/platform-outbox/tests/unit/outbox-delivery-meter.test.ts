import { type MeterProvider, metrics } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { OtelOutboxDeliveryMeter } from '../../infrastructure/outbox-delivery.meter';

const added: { value: number; labels: unknown }[] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createCounter: () => ({ add: (value: number, labels: unknown) => added.push({ value, labels }) }),
  }),
} as unknown as MeterProvider);

describe('OtelOutboxDeliveryMeter', () => {
  it('seeds every consumer and result at 0, so the first parked delivery has an increase', () => {
    // Act
    new OtelOutboxDeliveryMeter().seed(['capi', 'projection']);

    // Assert
    expect(added).toHaveLength(6);
    expect(added.every(({ value }) => value === 0)).toBe(true);
    expect(added.map(({ labels }) => labels)).toContainEqual({ consumer: 'projection', result: 'parked' });
  });
});
