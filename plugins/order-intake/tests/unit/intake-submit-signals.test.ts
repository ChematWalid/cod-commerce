import { type MeterProvider, metrics, type TracerProvider, trace } from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { IntakeResult } from '../../domain/intake';
import { IntakeSubmitSignals } from '../../infrastructure/intake-submit.signals';

const counted: { name: string; labels: unknown }[] = [];
const timed: { name: string; seconds: number; labels: unknown; bounds: unknown }[] = [];
const spans: { name: string; set: Record<string, unknown>; ended: boolean; errored: boolean }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({ add: (_n: number, labels: unknown) => counted.push({ name, labels }) }),
      createHistogram: (name: string, options: { advice: { explicitBucketBoundaries: unknown } }) => ({
        record: (seconds: number, labels: unknown) =>
          timed.push({ name, seconds, labels, bounds: options.advice.explicitBucketBoundaries }),
      }),
    }),
  } as unknown as MeterProvider);
  trace.setGlobalTracerProvider({
    getTracer: () => ({
      startActiveSpan: (name: string, run: (span: unknown) => unknown) => {
        const span = { name, set: {}, ended: false, errored: false };
        spans.push(span);
        return run({
          setAttribute: (key: string, value: unknown) => void (span.set[key as never] = value as never),
          setStatus: () => void (span.errored = true),
          end: () => void (span.ended = true),
        });
      },
    }),
  } as unknown as TracerProvider);
});

beforeEach(() => {
  counted.length = 0;
  timed.length = 0;
  spans.length = 0;
});

const KINDS = ['accepted', 'held', 'mismatch', 'used', 'refused', 'spooled'] as const;

describe('the order submit signals (S1, #507)', () => {
  it.each(KINDS)('counts a %s answer once with its duration and a span', async (kind) => {
    // Arrange
    const signals = new IntakeSubmitSignals();

    // Act
    await signals.measure(() => Promise.resolve({ kind } as IntakeResult));

    // Assert
    expect(counted).toEqual([{ name: 'orders_intake_total', labels: { result: kind } }]);
    expect(timed).toHaveLength(1);
    expect(timed[0]).toMatchObject({ name: 'order_intake_duration_seconds', labels: { result: kind } });
    expect(timed[0]?.bounds).toEqual([0.05, 0.1, 0.2, 0.4, 0.6, 1, 2, 5]);
    expect(spans).toEqual([{ name: 'order_intake.submit', set: { result: kind }, ended: true, errored: false }]);
  });

  it('counts a throw as error, ends the span failed and rethrows', async () => {
    // Arrange
    const signals = new IntakeSubmitSignals();

    // Act
    const outcome = signals.measure(() => Promise.reject(new Error('boom')));

    // Assert
    await expect(outcome).rejects.toThrow('boom');
    expect(counted).toEqual([{ name: 'orders_intake_total', labels: { result: 'error' } }]);
    expect(spans[0]).toMatchObject({ set: { result: 'error' }, ended: true, errored: true });
  });
});
