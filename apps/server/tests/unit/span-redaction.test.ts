import { SpanKind, SpanStatusCode, TraceFlags, type Attributes } from '@opentelemetry/api';
import { resourceFromAttributes } from '@opentelemetry/resources';
import type { tracing } from '@opentelemetry/sdk-node';
import { describe, expect, it } from 'vitest';
import { withRedactedSpans } from '../../src/config/observability/open-telemetry';
import { RedactingSpanProcessor } from '../../src/config/observability/redacting-span-processor';
import { redactCacheKey, redactedSpan, redactTokenPath } from '../../src/config/observability/span-redaction';

const SESSION_TOKEN = 'synthsessiontoken0123456789abcdef';
const VERIFY_TOKEN = 'synthverifytoken0123456789abcdef';
const SESSION_KEY = `vendure-session-cache:${SESSION_TOKEN}`;

const spanOf = (name: string, attributes: Attributes, events: tracing.TimedEvent[] = []): tracing.ReadableSpan => ({
  name,
  kind: SpanKind.SERVER,
  spanContext: () => ({ traceId: '0'.repeat(31) + '1', spanId: '0'.repeat(15) + '1', traceFlags: TraceFlags.SAMPLED }),
  startTime: [1, 0],
  endTime: [1, 2],
  status: { code: SpanStatusCode.UNSET },
  attributes,
  links: [],
  events,
  duration: [0, 2],
  ended: true,
  resource: resourceFromAttributes({}),
  instrumentationScope: { name: 'span-redaction-test' },
  droppedAttributesCount: 0,
  droppedEventsCount: 0,
  droppedLinksCount: 0,
});

describe('redactCacheKey', () => {
  it('replaces the session token at the end of a session cache key', () => {
    // Act
    const redacted = redactCacheKey(SESSION_KEY);

    // Assert
    expect(redacted).toBe('vendure-session-cache:?');
  });

  it('replaces a key that has no namespace as a whole', () => {
    // Act
    const redacted = redactCacheKey(SESSION_TOKEN);

    // Assert
    expect(redacted).toBe('?');
  });
});

describe('redactTokenPath', () => {
  it.each(['verify-email', 'reset-password', 'accept-invitation', 'confirm-email-change'])(
    'replaces the token segment after /%s/',
    (page) => {
      // Act
      const redacted = redactTokenPath(`https://api.example.com/auth/${page}/${VERIFY_TOKEN}?lang=ar`);

      // Assert
      expect(redacted).toBe(`https://api.example.com/auth/${page}/:token?lang=ar`);
    },
  );

  it('replaces the value of a token query parameter', () => {
    // Act
    const redacted = redactTokenPath(`/dashboard/verify-email?lang=ar&token=${VERIFY_TOKEN}#top`);

    // Assert
    expect(redacted).toBe('/dashboard/verify-email?lang=ar&token=?#top');
  });

  it('replaces the account key of a webhook URL and keeps the provider', () => {
    // Act
    const redacted = redactTokenPath('https://api.example.com/webhooks/yalidine/synthaccountkey01?x=1');

    // Assert
    expect(redacted).toBe('https://api.example.com/webhooks/yalidine/:accountKey?x=1');
  });

  it('leaves a path without a token unchanged, such as the OTP verification route', () => {
    // Act
    const redacted = redactTokenPath('/auth/verify-email-otp');

    // Assert
    expect(redacted).toBe('/auth/verify-email-otp');
  });
});

describe('redactedSpan', () => {
  it('redacts the cache key attribute and the key of cache.hit and cache.miss events', () => {
    // Arrange
    const span = spanOf('CacheService.get', { 'cache.key': SESSION_KEY, 'cache.hit': true }, [
      { time: [1, 1], name: 'cache.hit', attributes: { key: SESSION_KEY } },
      { time: [1, 1], name: 'cache.miss', attributes: { key: SESSION_KEY } },
    ]);

    // Act
    const redacted = redactedSpan(span);

    // Assert
    expect(redacted.attributes).toEqual({ 'cache.key': 'vendure-session-cache:?', 'cache.hit': true });
    expect(redacted.events.map((event) => event.attributes)).toEqual([
      { key: 'vendure-session-cache:?' },
      { key: 'vendure-session-cache:?' },
    ]);
    expect(JSON.stringify(redacted)).not.toContain(SESSION_TOKEN);
  });

  it('replaces a token path segment in the span name and every URL attribute', () => {
    // Arrange
    const path = `/auth/verify-email/${VERIFY_TOKEN}`;
    const span = spanOf(`POST ${path}`, {
      'http.target': path,
      'url.path': path,
      'url.full': `http://api:3000${path}`,
      'http.url': `http://api:3000${path}`,
      'http.route': path,
      'http.method': 'POST',
    });

    // Act
    const redacted = redactedSpan(span);

    // Assert
    expect(redacted.name).toBe('POST /auth/verify-email/:token');
    expect(redacted.attributes['url.full']).toBe('http://api:3000/auth/verify-email/:token');
    expect(redacted.attributes['http.method']).toBe('POST');
    expect(JSON.stringify(redacted)).not.toContain(VERIFY_TOKEN);
  });

  it('drops the new-convention url.query attribute, which may carry a token', () => {
    // Arrange
    const span = spanOf('GET /dashboard/verify-email', {
      'url.path': '/dashboard/verify-email',
      'url.query': `lang=ar&token=${VERIFY_TOKEN}`,
    });

    // Act
    const redacted = redactedSpan(span);

    // Assert
    expect(redacted.attributes).toEqual({ 'url.path': '/dashboard/verify-email' });
  });

  it('keeps the event key of a non-cache event and the span context', () => {
    // Arrange
    const span = spanOf('job', {}, [{ time: [1, 1], name: 'job.added', attributes: { key: 'dispatch:42' } }]);

    // Act
    const redacted = redactedSpan(span);

    // Assert
    expect(redacted.events[0]?.attributes).toEqual({ key: 'dispatch:42' });
    expect(redacted.spanContext()).toEqual(span.spanContext());
  });
});

describe('RedactingSpanProcessor', () => {
  const setUp = () => {
    const ended: tracing.ReadableSpan[] = [];
    const calls: string[] = [];
    const delegate: tracing.SpanProcessor = {
      onStart: () => calls.push('start'),
      onEnd: (span) => ended.push(span),
      forceFlush: () => {
        calls.push('flush');
        return Promise.resolve();
      },
      shutdown: () => {
        calls.push('shutdown');
        return Promise.resolve();
      },
    };
    return { ended, calls, processor: new RedactingSpanProcessor(delegate) };
  };

  it('hands the exporting processor a span without the session token', () => {
    // Arrange
    const { ended, processor } = setUp();

    // Act
    processor.onEnd(spanOf('CacheService.get', { 'cache.key': SESSION_KEY }));

    // Assert
    expect(ended).toHaveLength(1);
    expect(ended[0]?.attributes['cache.key']).toBe('vendure-session-cache:?');
  });

  it('forwards flush and shutdown to the exporting processor', async () => {
    // Arrange
    const { calls, processor } = setUp();

    // Act
    await processor.forceFlush();
    await processor.shutdown();

    // Assert
    expect(calls).toEqual(['flush', 'shutdown']);
  });
});

describe('withRedactedSpans', () => {
  it('puts every exporting span processor of the SDK configuration behind the redacting one', () => {
    // Arrange
    const exporting: tracing.SpanProcessor = {
      onStart: () => undefined,
      onEnd: () => undefined,
      forceFlush: () => Promise.resolve(),
      shutdown: () => Promise.resolve(),
    };

    // Act
    const configuration = withRedactedSpans({ spanProcessors: [exporting, exporting] });

    // Assert
    expect(configuration.spanProcessors).toEqual([
      expect.any(RedactingSpanProcessor),
      expect.any(RedactingSpanProcessor),
    ]);
  });
});
