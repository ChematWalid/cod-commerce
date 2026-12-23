import { type MeterProvider, metrics } from '@opentelemetry/api';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { providerLabelOf } from '../../domain/gateway-outcome';
import { OtelInboundReceiveMeter } from '../../infrastructure/inbound-receive.meter';

const counted: { name: string; value: number; labels: unknown }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({
        add: (value: number, labels: unknown) => counted.push({ name, value, labels }),
      }),
    }),
  } as unknown as MeterProvider);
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
