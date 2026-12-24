import { type MeterProvider, metrics, trace, type TracerProvider } from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InboundWebhookHandlerRegistry } from '../../application/handler-registry';
import type { InboundWebhookHandler } from '../../domain/inbound-webhook-handler';
import { OtelInboundProcessMeter } from '../../infrastructure/inbound-process.meter';

const RUNS = 'inbound_webhook_processing_total';
const DURATION = 'inbound_webhook_processing_seconds';

const recorded: { name: string; value: number; labels: unknown }[] = [];
const spans: { name: string; options: unknown; isFailed: boolean }[] = [];

const instrument = (name: string) => {
  const record = (value: number, labels: unknown) => recorded.push({ name, value, labels });
  return { add: record, record };
};

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({ createCounter: instrument, createHistogram: instrument }),
  } as unknown as MeterProvider);
  trace.setGlobalTracerProvider({
    getTracer: () => ({
      startActiveSpan: (name: string, options: unknown, work: (span: unknown) => unknown) => {
        const span = { name, options, isFailed: false };
        spans.push(span);
        return work({ setStatus: () => (span.isFailed = true), end: () => undefined });
      },
    }),
  } as unknown as TracerProvider);
});

beforeEach(() => {
  recorded.length = 0;
  spans.length = 0;
});

function build(...providers: string[]): OtelInboundProcessMeter {
  const registry = new InboundWebhookHandlerRegistry();
  for (const provider of providers) registry.register({ provider } as InboundWebhookHandler);
  return new OtelInboundProcessMeter(registry);
}

describe('OtelInboundProcessMeter (issue 557)', () => {
  it('starts every result of each registered provider at 0', () => {
    // Act
    build('demo').onApplicationBootstrap();

    // Assert
    expect(recorded).toEqual(
      ['processed', 'ignored', 'retry', 'failed'].map((result) => ({
        name: RUNS,
        value: 0,
        labels: { provider: 'demo', result },
      })),
    );
  });

  it.each(['processed', 'ignored'] as const)('counts a %s webhook and its seconds since receipt', (result) => {
    // Act
    build().ended('demo', result, 2500);

    // Assert
    expect(recorded).toEqual([
      { name: RUNS, value: 1, labels: { provider: 'demo', result } },
      { name: DURATION, value: 2.5, labels: { provider: 'demo' } },
    ]);
  });

  it.each(['retry', 'failed'] as const)('counts a %s run without a latency', (result) => {
    // Act
    build().ended('demo', result, 2500);

    // Assert
    expect(recorded).toEqual([{ name: RUNS, value: 1, labels: { provider: 'demo', result } }]);
  });

  it('runs the work in a span naming the provider only, failed when it throws', async () => {
    // Act
    const done = build().processing('demo', () => Promise.reject(new Error('boom')));

    // Assert
    await expect(done).rejects.toThrow('boom');
    expect(spans).toEqual([{ name: 'webhook.process', options: { attributes: { provider: 'demo' } }, isFailed: true }]);
  });

  it('never lets a failing meter reach the job', () => {
    // Arrange
    vi.spyOn(metrics, 'getMeter').mockImplementationOnce(() => {
      throw new TypeError('meter broke');
    });

    // Act and assert
    expect(() => {
      build().ended('demo', 'processed', 1);
    }).not.toThrow();
  });
});
