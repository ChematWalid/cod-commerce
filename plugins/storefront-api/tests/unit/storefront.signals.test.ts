import { type MeterProvider, metrics } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { OtelStorefrontSignals } from '../../infrastructure/storefront.signals';

const added: { name: string; value: number; labels: unknown }[] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createCounter: (name: string) => ({
      add: (value: number, labels?: unknown) => added.push({ name, value, labels }),
    }),
  }),
} as unknown as MeterProvider);

describe('OtelStorefrontSignals', () => {
  it('seeds every event and result at 0', () => {
    // Act
    new OtelStorefrontSignals().onApplicationBootstrap();

    // Assert
    expect(added).toHaveLength(11);
    expect(added.every(({ value }) => value === 0)).toBe(true);
  });

  it('counts a browser failure by event, a purge by result and a cart quote by outcome', () => {
    // Arrange
    added.length = 0;
    const signals = new OtelStorefrontSignals();

    // Act
    signals.clientIssue('order_failed');
    signals.cdnPurge('failed');
    signals.cartQuote('unavailable');

    // Assert
    expect(added).toEqual([
      { name: 'storefront_client_issues_total', value: 1, labels: { event: 'order_failed' } },
      { name: 'storefront_cdn_purges_total', value: 1, labels: { result: 'failed' } },
      { name: 'cart_quotes_total', value: 1, labels: { outcome: 'unavailable' } },
    ]);
  });
});
