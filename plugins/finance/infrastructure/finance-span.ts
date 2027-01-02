import { SpanStatusCode, trace } from '@opentelemetry/api';
import { FINANCE_METER_NAME } from '../domain/constants';

export function inFinanceSpan<T>(name: string, work: () => Promise<T>): Promise<T> {
  return trace.getTracer(FINANCE_METER_NAME).startActiveSpan(name, async (span) => {
    try {
      return await work();
    } catch (error: unknown) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}
