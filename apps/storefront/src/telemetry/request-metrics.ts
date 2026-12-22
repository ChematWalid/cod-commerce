import { type Attributes, type Histogram, metrics } from '@opentelemetry/api';
import type { ReadableSpan, SpanProcessor } from '@opentelemetry/sdk-trace-base';
import { STOREFRONT_METER_NAME } from '../../cache/metrics';

export const REQUEST_DURATION_METRIC = 'storefront_request_duration_seconds';
const DURATION_BUCKETS_SECONDS = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
/** The `next.span_type` of the span Next opens for each request it serves. */
const REQUEST_SPAN_TYPE = 'BaseServer.handleRequest';
/** Probed every few seconds: they would outnumber buyers at quiet hours and hide failing pages. */
const PROBE_ROUTES: ReadonlySet<string> = new Set(['/livez', '/readyz', '/api/readyz']);

/**
 * The labels of a request span, or `undefined` for any other span: the route pattern Next matched (never the path,
 * host or query) and the status class.
 */
function requestLabelsOf(span: ReadableSpan): Attributes | undefined {
  const { attributes } = span;
  if (attributes['next.span_type'] !== REQUEST_SPAN_TYPE) return undefined;
  const route = attributes['http.route'] ?? attributes['next.route'];
  const status = attributes['http.status_code'];
  const code = typeof status === 'number' ? status : undefined;
  if (typeof route !== 'string') {
    // The proxy's own pass has a span without a route: counting it would count every page twice. Its failures stay.
    return code !== undefined && code >= 500 ? { route: 'other', status: '5xx' } : undefined;
  }
  if (PROBE_ROUTES.has(route)) return undefined;
  return { route, status: code === undefined ? 'unknown' : `${String(Math.trunc(code / 100))}xx` };
}

/** Times every request Next serves, from its own spans (ADR 0015); it never throws into the request. */
export function requestMetrics(): SpanProcessor {
  let durations: Histogram | undefined;
  return {
    onStart: () => undefined,
    onEnd(span) {
      try {
        const labels = requestLabelsOf(span);
        if (labels === undefined) return;
        durations ??= metrics.getMeter(STOREFRONT_METER_NAME).createHistogram(REQUEST_DURATION_METRIC, {
          unit: 's',
          description: 'Requests the storefront served, by route pattern and status class',
          advice: { explicitBucketBoundaries: DURATION_BUCKETS_SECONDS },
        });
        const [seconds, nanos] = span.duration;
        durations.record(seconds + nanos / 1e9, labels);
      } catch {
        // Dropped on purpose: a lost measurement is better than a failed page.
      }
    },
    forceFlush: () => Promise.resolve(),
    shutdown: () => Promise.resolve(),
  };
}
