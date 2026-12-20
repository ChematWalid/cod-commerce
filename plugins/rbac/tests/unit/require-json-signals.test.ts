import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { contentTypeBucketOf, JsonRefusalSignals } from '../../api/require-json.signals';
import { JSON_REQUIRED_LOG_INTERVAL_MS, JSON_REQUIRED_REFUSED_METRIC } from '../../domain/constants';

const counted: { name: string; labels: unknown }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({ add: (_n: number, labels: unknown) => counted.push({ name, labels }) }),
    }),
  } as unknown as MeterProvider);
});

afterEach(() => {
  counted.length = 0;
  vi.restoreAllMocks();
});

describe('the CSRF guard signals (D4981)', () => {
  it.each([
    [undefined, 'none'],
    ['', 'none'],
    ['Application/JSON; charset=utf-8', 'json'],
    ['application/x-www-form-urlencoded', 'form'],
    ['multipart/form-data; boundary=----x', 'multipart'],
    ['text/plain;charset=UTF-8', 'text'],
    ['application/jsonp', 'other'],
    ['x'.repeat(500), 'other'],
  ] as const)('buckets the content type %j as %s', (header, bucket) => {
    // Act
    const found = contentTypeBucketOf(header);

    // Assert
    expect(found).toBe(bucket);
  });

  it('counts every refusal by route template and bucket, and logs a route at most once per interval', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    let now = 1_000;
    const signals = new JsonRefusalSignals(() => now);
    const confirm = { route: '/orders/confirm/:id', method: 'POST', contentType: 'form' } as const;

    // Act
    signals.record(confirm);
    signals.record(confirm);
    signals.record({ route: '/orders/bulk', method: 'POST', contentType: 'none' });
    now += JSON_REQUIRED_LOG_INTERVAL_MS;
    signals.record(confirm);

    // Assert
    expect(counted).toEqual([
      { name: JSON_REQUIRED_REFUSED_METRIC, labels: { route: '/orders/confirm/:id', content_type: 'form' } },
      { name: JSON_REQUIRED_REFUSED_METRIC, labels: { route: '/orders/confirm/:id', content_type: 'form' } },
      { name: JSON_REQUIRED_REFUSED_METRIC, labels: { route: '/orders/bulk', content_type: 'none' } },
      { name: JSON_REQUIRED_REFUSED_METRIC, labels: { route: '/orders/confirm/:id', content_type: 'form' } },
    ]);
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown)).toEqual([
      { event: 'request.json-required', route: '/orders/confirm/:id', method: 'POST', contentType: 'form' },
      { event: 'request.json-required', route: '/orders/bulk', method: 'POST', contentType: 'none' },
      { event: 'request.json-required', route: '/orders/confirm/:id', method: 'POST', contentType: 'form' },
    ]);
  });
});
