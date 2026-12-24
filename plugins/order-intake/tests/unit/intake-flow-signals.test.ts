import { type MeterProvider, metrics } from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OtelIntakeFlowMeter } from '../../infrastructure/intake-flow.signals';

let broken = false;
const counted: { name: string; count: number; labels: unknown }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({
        add: (count: number, labels: unknown) => {
          if (broken) throw new Error('broken sdk');
          counted.push({ name, count, labels });
        },
      }),
    }),
  } as unknown as MeterProvider);
});

beforeEach(() => {
  broken = false;
  counted.length = 0;
});

describe('the counters around the submit (issue 553)', () => {
  it('counts each flow once under its own metric with one low-cardinality label', () => {
    // Arrange
    const meter = new OtelIntakeFlowMeter();

    // Act
    meter.tokenChecked('expired');
    meter.spoolReplayed('dead');
    meter.abandonedSent('stored');
    meter.visitorsFlushed('written', 12);

    // Assert
    expect(counted).toEqual([
      { name: 'quote_token_verifications_total', count: 1, labels: { surface: 'intake', result: 'expired' } },
      { name: 'intake_spool_replay_total', count: 1, labels: { outcome: 'dead' } },
      { name: 'abandoned_checkout_events_total', count: 1, labels: { outcome: 'stored' } },
      { name: 'visitor_flush_total', count: 12, labels: { outcome: 'written' } },
    ]);
  });

  it('starts every series at 0 at bootstrap', () => {
    // Act
    new OtelIntakeFlowMeter().onApplicationBootstrap();

    // Assert
    expect(counted.every(({ count }) => count === 0)).toBe(true);
    expect(counted.map(({ name }) => name)).toEqual([
      ...Array<string>(7).fill('quote_token_verifications_total'),
      ...Array<string>(7).fill('intake_spool_replay_total'),
      ...Array<string>(4).fill('abandoned_checkout_events_total'),
      ...Array<string>(3).fill('visitor_flush_total'),
    ]);
  });

  it('never throws when the meter is broken', () => {
    // Arrange
    broken = true;
    const meter = new OtelIntakeFlowMeter();

    // Act
    const record = (): void => {
      meter.onApplicationBootstrap();
      meter.tokenChecked('ok');
      meter.spoolReplayed('replayed');
      meter.abandonedSent('error');
      meter.visitorsFlushed('dropped', 1);
    };

    // Assert
    expect(record).not.toThrow();
  });
});
