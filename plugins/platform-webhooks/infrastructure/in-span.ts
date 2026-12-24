import { type Attributes, type Span, SpanStatusCode, trace } from '@opentelemetry/api';
import { WEBHOOKS_METER_NAME } from '../domain/constants';

/** Runs `work` in an active span of the platform tracer; a throw marks the span failed and goes on. */
export const inSpan = <T>(name: string, attributes: Attributes, work: (span: Span) => Promise<T>): Promise<T> =>
  trace.getTracer(WEBHOOKS_METER_NAME).startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await work(span);
    } catch (error: unknown) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
