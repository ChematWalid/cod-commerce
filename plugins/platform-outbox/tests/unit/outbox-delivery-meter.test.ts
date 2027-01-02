import { type MeterProvider, metrics } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { OtelOutboxDeliveryMeter } from '../../infrastructure/outbox-delivery.meter';

const added: { name: string; value: number; labels: unknown }[] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createCounter: (name: string) => ({
      add: (value: number, labels?: unknown) => added.push({ name, value, labels }),
    }),
    createHistogram: (name: string) => ({
      record: (value: number, labels: unknown) => added.push({ name, value, labels }),
    }),
  }),
} as unknown as MeterProvider);

describe('OtelOutboxDeliveryMeter', () => {
  it('seeds every consumer, the unknown one too, and result at 0, so the first parked delivery has an increase', () => {
    // Act
    new OtelOutboxDeliveryMeter().seed(['capi', 'projection']);

    // Assert
    expect(added).toHaveLength(12);
    expect(added.every(({ value }) => value === 0)).toBe(true);
    expect(added.map(({ labels }) => labels)).toContainEqual({ consumer: 'projection', result: 'parked' });
    expect(added.map(({ labels }) => labels)).toContainEqual({ consumer: 'unknown', result: 'failed' });
  });

  it('records a handled delivery, a written event and a sweep by consumer and topic only', () => {
    // Arrange
    added.length = 0;
    const meter = new OtelOutboxDeliveryMeter();

    // Act
    meter.handled('capi', { seconds: 1, lagSeconds: 9, attempts: 2 });
    meter.written('order.confirmed');
    meter.requeued(3);

    // Assert
    expect(added).toEqual([
      { name: 'outbox_delivery_duration_seconds', value: 1, labels: { consumer: 'capi' } },
      { name: 'outbox_delivery_lag_seconds', value: 9, labels: { consumer: 'capi' } },
      { name: 'outbox_delivery_attempts', value: 2, labels: { consumer: 'capi' } },
      { name: 'outbox_events_written_total', value: 1, labels: { topic: 'order.confirmed' } },
      { name: 'outbox_sweeper_requeued_total', value: 3, labels: undefined },
    ]);
  });
});
