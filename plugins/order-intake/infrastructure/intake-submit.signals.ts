import { type Counter, type Histogram, SpanStatusCode, metrics, trace } from '@opentelemetry/api';
import { Injectable } from '@nestjs/common';
import {
  INTAKE_SUBMIT_BUCKETS_S,
  INTAKE_SUBMIT_METRICS as M,
  INTAKE_SUBMIT_SPAN,
  type IntakeSubmitResult,
  PLATFORM_METER_NAME,
} from '../domain/constants';
import type { IntakeResult } from '../domain/intake';
import type { IntakeSubmitMeter } from '../domain/ports/intake-submit-meter.port';

/**
 * The submit path's signals on the platform meter and tracer (P4 phase-end S1, #507): a span, `orders_intake_total`
 * and `order_intake_duration_seconds`, both labelled `result` only. Never a store, business, phone or order id: the
 * span carries `result` too, and the JSON logs hold the ids. Instruments are taken on first use, so a provider
 * registered after boot still counts (D3418).
 */
@Injectable()
export class IntakeSubmitSignals implements IntakeSubmitMeter {
  private instruments: { total: Counter; duration: Histogram } | undefined;

  /** Runs `work` in the submit span; an answer or a throw is counted once, with its duration, then returned or rethrown. */
  measure(work: () => Promise<IntakeResult>): Promise<IntakeResult> {
    const started = performance.now();
    return trace.getTracer(PLATFORM_METER_NAME).startActiveSpan(INTAKE_SUBMIT_SPAN, async (span) => {
      let result: IntakeSubmitResult = 'error';
      try {
        const answer = await work();
        result = answer.kind;
        return answer;
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.setAttribute('result', result);
        span.end();
        this.record(result, (performance.now() - started) / 1000);
      }
    });
  }

  private record(result: IntakeSubmitResult, seconds: number): void {
    const meter = metrics.getMeter(PLATFORM_METER_NAME);
    this.instruments ??= {
      total: meter.createCounter(M.total, { description: 'Storefront order submits by answer' }),
      duration: meter.createHistogram(M.duration, {
        description: 'Storefront order submit, request to answer',
        unit: 's',
        advice: { explicitBucketBoundaries: INTAKE_SUBMIT_BUCKETS_S },
      }),
    };
    this.instruments.total.add(1, { result });
    this.instruments.duration.record(seconds, { result });
  }
}
