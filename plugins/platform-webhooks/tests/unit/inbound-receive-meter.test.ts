import { type MeterProvider, metrics, trace, type TracerProvider } from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerLabelOf } from '../../domain/gateway-outcome';
import { OtelInboundReceiveMeter } from '../../infrastructure/inbound-receive.meter';

const counted: { name: string; value: number; labels: unknown }[] = [];
const timed: { name: string; labels: unknown }[] = [];
const spans: { name: string; attributes: unknown; isFailed: boolean }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({
        add: (value: number, labels: unknown) => counted.push({ name, value, labels }),
      }),
      createHistogram: (name: string) => ({
        record: (_value: number, labels: unknown) => timed.push({ name, labels }),
      }),
    }),
  } as unknown as MeterProvider);
  trace.setGlobalTracerProvider({
    getTracer: () => ({
      startActiveSpan: (name: string, _options: unknown, work: (span: unknown) => unknown) => {
        const span = { name, attributes: {} as unknown, isFailed: false };
        spans.push(span);
        return work({
          setAttributes: (attributes: unknown) => (span.attributes = attributes),
          setStatus: () => (span.isFailed = true),
          end: () => undefined,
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

describe('inbound_webhooks_total (S6)', () => {
  it('counts a request under its registered provider and outcome', () => {
    // Act
    new OtelInboundReceiveMeter().received('demo', 'bad-signature');

    // Assert
    expect(counted).toEqual([
      { name: 'inbound_webhooks_total', value: 1, labels: { provider: 'demo', result: 'bad-signature' } },
    ]);
  });

  it('never lets a failing meter reach the sender', () => {
    // Arrange
    vi.spyOn(metrics, 'getMeter').mockImplementationOnce(() => {
      throw new TypeError('meter broke');
    });

    // Act and assert
    expect(() => {
      new OtelInboundReceiveMeter().received('demo', 'accepted');
    }).not.toThrow();
  });

  it.each(['unknown-provider', 'disabled', 'subscription-refused', 'error'] as const)(
    'never uses the caller-supplied path segment as a label on %s',
    (outcome) => {
      expect(providerLabelOf('attacker-chosen-value', outcome)).toBe('unknown');
    },
  );

  it.each(['accepted', 'duplicate', 'unknown-account', 'bad-signature', 'subscription-echoed'] as const)(
    'keeps the provider the registry vouched for on %s',
    (outcome) => {
      expect(providerLabelOf('demo', outcome)).toBe('demo');
    },
  );
});

describe('receiving a webhook (issue 557)', () => {
  it.each(['accepted', 'duplicate'] as const)('times the answer of a verified webhook: %s', async (outcome) => {
    // Act
    const answered = await new OtelInboundReceiveMeter().receiving('demo', () => Promise.resolve(outcome));

    // Assert
    expect(answered).toBe(outcome);
    expect(timed).toEqual([{ name: 'inbound_webhook_ack_seconds', labels: { provider: 'demo' } }]);
    expect(counted.map(({ labels }) => labels)).toEqual([{ provider: 'demo', result: outcome }]);
    expect(spans).toEqual([
      { name: 'webhook.receive', attributes: { provider: 'demo', result: outcome }, isFailed: false },
    ]);
  });

  it.each(['disabled', 'unknown-provider', 'unknown-account', 'bad-signature', 'no-secret'] as const)(
    'counts but never times a request nobody signed for: %s',
    async (outcome) => {
      // Act
      await new OtelInboundReceiveMeter().receiving('demo', () => Promise.resolve(outcome));

      // Assert
      expect(counted).toHaveLength(1);
      expect(timed).toEqual([]);
    },
  );

  it('keeps an unregistered path segment out of the span', async () => {
    // Act
    await new OtelInboundReceiveMeter().receiving('attacker-chosen', () => Promise.resolve('unknown-provider'));

    // Assert
    expect(JSON.stringify([spans, counted])).not.toContain('attacker-chosen');
  });

  it('counts a thrown fault as error, fails the span and throws it on', async () => {
    // Act
    const answered = new OtelInboundReceiveMeter().receiving('demo', () => Promise.reject(new Error('database down')));

    // Assert
    await expect(answered).rejects.toThrow('database down');
    expect(counted.map(({ labels }) => labels)).toEqual([{ provider: 'unknown', result: 'error' }]);
    expect(timed).toEqual([]);
    expect(spans[0]?.isFailed).toBe(true);
  });
});
