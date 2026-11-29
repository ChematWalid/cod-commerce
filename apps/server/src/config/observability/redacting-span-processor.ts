import type { Context } from '@opentelemetry/api';
import type { tracing } from '@opentelemetry/sdk-node';
import { redactedSpan } from './span-redaction';

/**
 * Wraps the exporting span processor so every ended span reaches it with its bearer secrets redacted (#366): the
 * session token in Vendure's `cache.key` attribute and `cache.hit` / `cache.miss` events, which its telemetry plugin
 * always records, and a token in a URL path. The collector redacts them again as a backstop.
 */
export class RedactingSpanProcessor implements tracing.SpanProcessor {
  constructor(private readonly exporting: tracing.SpanProcessor) {}

  onStart(span: tracing.Span, parentContext: Context): void {
    this.exporting.onStart(span, parentContext);
  }

  onEnd(span: tracing.ReadableSpan): void {
    this.exporting.onEnd(redactedSpan(span));
  }

  forceFlush(): Promise<void> {
    return this.exporting.forceFlush();
  }

  shutdown(): Promise<void> {
    return this.exporting.shutdown();
  }
}
