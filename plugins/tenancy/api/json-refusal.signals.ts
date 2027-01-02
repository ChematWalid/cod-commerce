import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { JSON_REQUIRED_LOG_INTERVAL_MS, JSON_REQUIRED_REFUSED_METRIC, TENANCY_METER_NAME } from '../domain/constants';

const LOG_CONTEXT = 'RequireJson';
const LOG_EVENT = 'request.json-required';

export type ContentTypeBucket = 'json' | 'form' | 'multipart' | 'text' | 'none' | 'other';

export function contentTypeBucketOf(contentType: string | undefined): ContentTypeBucket {
  const media = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (media === '') return 'none';
  if (media === 'application/json') return 'json';
  if (media === 'application/x-www-form-urlencoded') return 'form';
  if (media.startsWith('multipart/')) return 'multipart';
  if (media.startsWith('text/')) return 'text';
  return 'other';
}

export interface JsonRefusal {
  readonly route: string;
  readonly method: string;
  readonly contentType: ContentTypeBucket;
}

export class JsonRefusalSignals {
  private refused: Counter | undefined;
  private readonly lastLogged = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  record(refusal: JsonRefusal): void {
    this.refused ??= metrics
      .getMeter(TENANCY_METER_NAME)
      .createCounter(JSON_REQUIRED_REFUSED_METRIC, { description: 'REST writes refused for not saying JSON (CSRF)' });
    this.refused.add(1, { route: refusal.route, content_type: refusal.contentType });
    const at = this.now();
    const last = this.lastLogged.get(refusal.route);
    if (last !== undefined && at - last < JSON_REQUIRED_LOG_INTERVAL_MS) return;
    this.lastLogged.set(refusal.route, at);
    Logger.warn(JSON.stringify({ event: LOG_EVENT, ...refusal }), LOG_CONTEXT);
  }
}
