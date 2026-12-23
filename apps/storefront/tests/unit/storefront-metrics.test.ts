import { type MeterProvider, metrics } from '@opentelemetry/api';
import type { ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { describe, expect, it } from 'vitest';
import { countCacheLookup } from '../../cache/metrics';
import { requestMetrics } from '../../src/telemetry/request-metrics';

const added: { name: string; value: number; labels: unknown }[] = [];
const keep = (name: string) => (value: number, labels: unknown) => added.push({ name, value, labels });
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createCounter: (name: string) => ({ add: keep(name) }),
    createHistogram: (name: string) => ({ record: keep(name) }),
  }),
} as unknown as MeterProvider);

const spanOf = (attributes: Record<string, string | number>): ReadableSpan =>
  ({ attributes, duration: [1, 500_000_000] }) as unknown as ReadableSpan;

describe('requestMetrics', () => {
  it('times a request by route pattern and status class, and nothing else of it', () => {
    // Arrange
    added.length = 0;

    // Act
    requestMetrics().onEnd(
      spanOf({
        'next.span_type': 'BaseServer.handleRequest',
        'http.route': '/_t/[locale]/[storeId]/[binding]/products',
        'http.status_code': 503,
        'http.target': '/products?q=0555000000',
      }),
    );

    // Assert
    expect(added).toEqual([
      {
        name: 'storefront_request_duration_seconds',
        value: 1.5,
        labels: { route: '/_t/[locale]/[storeId]/[binding]/products', status: '5xx' },
      },
    ]);
  });

  it('counts a page once: not the proxy pass without a route, nor the probes', () => {
    // Arrange
    added.length = 0;
    const span = { 'next.span_type': 'BaseServer.handleRequest' };

    // Act
    requestMetrics().onEnd(spanOf({ ...span, 'http.status_code': 200 }));
    requestMetrics().onEnd(spanOf({ ...span, 'http.route': '/livez', 'http.status_code': 200 }));
    requestMetrics().onEnd(spanOf({ ...span, 'http.status_code': 502 }));

    // Assert
    expect(added.map(({ labels }) => labels)).toEqual([{ route: 'other', status: '5xx' }]);
  });

  it('ignores every other span', () => {
    // Arrange
    added.length = 0;

    // Act
    requestMetrics().onEnd(spanOf({ 'next.span_type': 'AppRender.fetch' }));

    // Assert
    expect(added).toEqual([]);
  });
});

describe('countCacheLookup', () => {
  it('counts a lookup by layer and result', () => {
    // Arrange
    added.length = 0;

    // Act
    countCacheLookup('isr', false);

    // Assert
    expect(added).toEqual([
      { name: 'storefront_cache_lookups_total', value: 1, labels: { layer: 'isr', result: 'miss' } },
    ]);
  });
});
