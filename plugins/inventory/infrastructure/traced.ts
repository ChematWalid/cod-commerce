import { SpanStatusCode, trace } from '@opentelemetry/api';
import { INVENTORY_METER_NAME, type INVENTORY_SPANS } from '../domain/constants';

type SpanName = (typeof INVENTORY_SPANS)[keyof typeof INVENTORY_SPANS];

export const traced = <T>(name: SpanName, work: () => Promise<T>): Promise<T> =>
  trace.getTracer(INVENTORY_METER_NAME).startActiveSpan(name, async (span) => {
    try {
      return await work();
    } catch (error: unknown) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
