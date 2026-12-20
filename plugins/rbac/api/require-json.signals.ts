import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { JSON_REQUIRED_LOG_INTERVAL_MS, JSON_REQUIRED_REFUSED_METRIC, RBAC_METER_NAME } from '../domain/constants';

const LOG_CONTEXT = 'RequireJson';
const LOG_EVENT = 'request.json-required';

/** A refused write's content type, reduced to a closed set: a raw header value never becomes a label. */
export type ContentTypeBucket = 'json' | 'form' | 'multipart' | 'text' | 'none' | 'other';

/** The bucket of a `Content-Type` header value, by its media type alone (parameters dropped). */
export function contentTypeBucketOf(contentType: string | undefined): ContentTypeBucket {
  const media = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (media === '') return 'none';
  if (media === 'application/json') return 'json';
  if (media === 'application/x-www-form-urlencoded') return 'form';
  if (media.startsWith('multipart/')) return 'multipart';
  if (media.startsWith('text/')) return 'text';
  return 'other';
}

/** One refusal as the signals see it: the route template (never the URL), the method and the bucket. */
export interface JsonRefusal {
  readonly route: string;
  readonly method: string;
  readonly contentType: ContentTypeBucket;
}

/**
 * Counts every refusal (`api_json_required_refused_total{route, content_type}`) and logs it at warn level, at most
 * once per route per {@link JSON_REQUIRED_LOG_INTERVAL_MS}, with no PII (D4981).
 * shortcut: the log limit is per process, so N api replicas write up to N lines a minute per route; share it in Valkey
 * if that ever floods the logs.
 */
export class JsonRefusalSignals {
  private refused: Counter | undefined;
  private readonly lastLogged = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Records `refusal`. */
  record(refusal: JsonRefusal): void {
    this.refused ??= metrics
      .getMeter(RBAC_METER_NAME)
      .createCounter(JSON_REQUIRED_REFUSED_METRIC, { description: 'REST writes refused for not saying JSON (CSRF)' });
    this.refused.add(1, { route: refusal.route, content_type: refusal.contentType });
    const at = this.now();
    const last = this.lastLogged.get(refusal.route);
    if (last !== undefined && at - last < JSON_REQUIRED_LOG_INTERVAL_MS) return;
    // Route templates are a closed set, so the map holds one entry per guarded route at most.
    this.lastLogged.set(refusal.route, at);
    Logger.warn(JSON.stringify({ event: LOG_EVENT, ...refusal }), LOG_CONTEXT);
  }
}
