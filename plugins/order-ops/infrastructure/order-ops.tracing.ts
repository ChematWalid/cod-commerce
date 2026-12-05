import { SpanStatusCode, trace } from '@opentelemetry/api';
import { ORDER_OPS_METER_NAME } from '../domain/constants';
import type { Annotate, SpanAttributes } from '../domain/ports/order-ops-meter.port';

/** Runs `work` in a span of the platform tracer; a throw marks the span failed and goes on (D4216). */
export async function inSpan<T>(
  name: string,
  attributes: SpanAttributes,
  work: (annotate: Annotate) => Promise<T>,
): Promise<T> {
  return trace.getTracer(ORDER_OPS_METER_NAME).startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await work((key, value) => void span.setAttribute(key, value));
    } catch (error: unknown) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}
