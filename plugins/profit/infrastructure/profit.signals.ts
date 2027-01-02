import { RateLimitedError } from '@cod/plugin-rate-limit';
import { describeFailure, DomainError, quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, type Histogram, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { PROFIT_VIEWS, type ProfitView } from '../application/report-ports';
import {
  PROFIT_DURATION_BUCKETS_S,
  PROFIT_FAILURE_MAX_LENGTH,
  PROFIT_METER_NAME,
  PROFIT_METRICS,
  PROFIT_SPAN,
  PROFIT_TARGET_S,
} from '../domain/constants';
import { ProfitRangeTooLargeError } from '../domain/errors';

const LOG_CONTEXT = 'Profit';
const OUTCOMES = ['answered', 'refused', 'too-large', 'failed'] as const;
type Outcome = (typeof OUTCOMES)[number];

@Injectable()
export class OtelProfitSignals implements OnApplicationBootstrap {
  private reports: Counter | undefined;
  private duration: Histogram | undefined;

  onApplicationBootstrap(): void {
    for (const view of PROFIT_VIEWS) for (const outcome of OUTCOMES) this.count(view, outcome, 0);
  }

  measured<T>(view: ProfitView, { businessId }: TenantScope, work: () => Promise<T>): Promise<T> {
    const startedAt = performance.now();
    return trace.getTracer(PROFIT_METER_NAME).startActiveSpan(PROFIT_SPAN, { attributes: { view } }, async (span) => {
      try {
        const answer = await work();
        this.count(view, 'answered');
        this.tellTime(view, businessId, (performance.now() - startedAt) / 1000);
        return answer;
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        this.tellFailure(view, businessId, error);
        throw error;
      } finally {
        span.end();
      }
    });
  }

  private tellFailure(view: ProfitView, businessId: string, error: unknown): void {
    if (error instanceof ProfitRangeTooLargeError) {
      this.count(view, 'too-large');
      Logger.warn(JSON.stringify({ event: 'profit.report.too-large', view, businessId }), LOG_CONTEXT);
      return;
    }
    if (error instanceof DomainError || error instanceof RateLimitedError) {
      this.count(view, 'refused');
      return;
    }
    this.count(view, 'failed');
    const failure = describeFailure(error, PROFIT_FAILURE_MAX_LENGTH);
    Logger.error(JSON.stringify({ event: 'profit.report.failed', view, businessId, failure }), LOG_CONTEXT);
  }

  private tellTime(view: ProfitView, businessId: string, seconds: number): void {
    this.time(view, seconds);
    if (seconds <= PROFIT_TARGET_S) return;
    Logger.warn(JSON.stringify({ event: 'profit.report.slow', view, businessId, seconds }), LOG_CONTEXT);
  }

  private time(view: ProfitView, seconds: number): void {
    quietly(() => {
      this.duration ??= metrics.getMeter(PROFIT_METER_NAME).createHistogram(PROFIT_METRICS.duration, {
        description: 'One view of the profit report worked out',
        unit: 's',
        advice: { explicitBucketBoundaries: PROFIT_DURATION_BUCKETS_S },
      });
      this.duration.record(seconds, { view });
    });
  }

  private count(view: ProfitView, outcome: Outcome, times = 1): void {
    quietly(() => {
      this.reports ??= metrics
        .getMeter(PROFIT_METER_NAME)
        .createCounter(PROFIT_METRICS.reports, { description: 'Views of the profit report, by what became of them' });
      this.reports.add(times, { view, outcome });
    });
  }
}
