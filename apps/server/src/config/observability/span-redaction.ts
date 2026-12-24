import type { Attributes, AttributeValue } from '@opentelemetry/api';
import type { tracing } from '@opentelemetry/sdk-node';

/**
 * Bearer secrets that must never leave the process in a span (#366, ADR 0015 "PII scrubbing"). The collector's
 * `transform/scrub` applies the same rules as a backstop.
 */

/** The span attribute Vendure's `CacheService` hooks set to the cache key (`@vendure/telemetry-plugin`). */
export const CACHE_KEY_ATTRIBUTE = 'cache.key';

/** Prefix of the span events (`cache.hit`, `cache.miss`) those hooks add with the key in their `key` attribute. */
export const CACHE_EVENT_PREFIX = 'cache.';

/** The event attribute that holds the cache key. */
export const CACHE_EVENT_KEY_ATTRIBUTE = 'key';

/** What replaces the last segment of a cache key: a session key is `vendure-session-cache:<session token>`. */
export const REDACTED_CACHE_SEGMENT = '?';

/** The pages whose token may ride in a path segment (`POST /auth/verify-email/:token`) or a query parameter. */
export const TOKEN_PATH_PAGES = [
  'verify-email',
  'reset-password',
  'accept-invitation',
  'confirm-email-change',
] as const;

/** What replaces a token path segment, in the route-template form. */
export const TOKEN_PATH_PLACEHOLDER = ':token';

/** What replaces the value of a `token` query parameter. */
export const REDACTED_QUERY_VALUE = '?';

/** The span attributes that carry a URL, a path or a route, under the old and new HTTP semantic conventions. */
export const URL_ATTRIBUTES = ['url.full', 'http.url', 'http.target', 'url.path', 'http.route'] as const;

/**
 * The new-convention query string attribute (no leading `?`): dropped whole, as the collector does, since any parameter
 * may carry a token or a buyer field.
 */
export const URL_QUERY_ATTRIBUTE = 'url.query';

/** What replaces the account key of an inbound webhook URL (`/webhooks/:provider/:accountKey`). */
export const ACCOUNT_KEY_PLACEHOLDER = ':accountKey';

const LAST_KEY_SEGMENT = /[^:]+$/;
const WEBHOOK_ACCOUNT_KEY = /(\/webhooks\/[^/?#]+\/)[^/?#]+/g;
const TOKEN_PATH_SEGMENT = new RegExp(`/(${TOKEN_PATH_PAGES.join('|')})/[^/?#]+`, 'g');
const TOKEN_QUERY_VALUE = /([?&]token=)[^&#]*/g;

/** A cache key with its last segment, which for a session is the raw session token, replaced. */
export function redactCacheKey(key: string): string {
  return key.replace(LAST_KEY_SEGMENT, REDACTED_CACHE_SEGMENT);
}

/** A URL, path or span name with any token or webhook account key segment and `token` query value replaced. */
export function redactTokenPath(value: string): string {
  return value
    .replace(TOKEN_PATH_SEGMENT, `/$1/${TOKEN_PATH_PLACEHOLDER}`)
    .replace(WEBHOOK_ACCOUNT_KEY, `$1${ACCOUNT_KEY_PLACEHOLDER}`)
    .replace(TOKEN_QUERY_VALUE, `$1${REDACTED_QUERY_VALUE}`);
}

const redactString = (
  value: AttributeValue | undefined,
  redact: (text: string) => string,
): AttributeValue | undefined => (typeof value === 'string' ? redact(value) : value);

/** The span attributes with the cache key and every URL attribute redacted and `url.query` dropped; the rest kept. */
export function redactSpanAttributes(attributes: Attributes): Attributes {
  const redacted: Attributes = Object.fromEntries(
    Object.entries(attributes).filter(([name]) => name !== URL_QUERY_ATTRIBUTE),
  );
  if (CACHE_KEY_ATTRIBUTE in redacted) {
    redacted[CACHE_KEY_ATTRIBUTE] = redactString(redacted[CACHE_KEY_ATTRIBUTE], redactCacheKey);
  }
  for (const name of URL_ATTRIBUTES) {
    if (name in redacted) redacted[name] = redactString(redacted[name], redactTokenPath);
  }
  return redacted;
}

/** A `cache.*` event with its key redacted; any other event is returned unchanged. */
export function redactEvent(event: tracing.TimedEvent): tracing.TimedEvent {
  const attributes = event.attributes;
  if (!event.name.startsWith(CACHE_EVENT_PREFIX) || attributes === undefined) return event;
  if (!(CACHE_EVENT_KEY_ATTRIBUTE in attributes)) return event;
  const key = redactString(attributes[CACHE_EVENT_KEY_ATTRIBUTE], redactCacheKey);
  return { ...event, attributes: { ...attributes, [CACHE_EVENT_KEY_ATTRIBUTE]: key } };
}

/** A read-only view of an ended span with its name, attributes and events redacted, for the exporting processor. */
export function redactedSpan(span: tracing.ReadableSpan): tracing.ReadableSpan {
  return {
    name: redactTokenPath(span.name),
    kind: span.kind,
    spanContext: () => span.spanContext(),
    parentSpanContext: span.parentSpanContext,
    startTime: span.startTime,
    endTime: span.endTime,
    status: span.status,
    attributes: redactSpanAttributes(span.attributes),
    links: span.links,
    events: span.events.map(redactEvent),
    duration: span.duration,
    ended: span.ended,
    resource: span.resource,
    instrumentationScope: span.instrumentationScope,
    droppedAttributesCount: span.droppedAttributesCount,
    droppedEventsCount: span.droppedEventsCount,
    droppedLinksCount: span.droppedLinksCount,
  };
}
