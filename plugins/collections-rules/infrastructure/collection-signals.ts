import { quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, type Histogram, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  MEMBERSHIP_EVENTS_METRIC,
  PLATFORM_METER_NAME,
  RECOMPUTE_DURATION_BUCKETS_SECONDS,
  RECOMPUTE_DURATION_METRIC,
  RECOMPUTE_METRIC,
  VERSION_CHECKS_METRIC,
} from '../domain/constants';
import {
  type CollectionSignalsPort,
  MEMBERSHIP_OUTCOMES,
  type MembershipOutcome,
  RECOMPUTE_OUTCOMES,
  type RecomputeOutcome,
  VERSION_CHECK_OUTCOMES,
  type VersionCheckOutcome,
} from '../domain/ports/collection-signals.port';

const LOG_CONTEXT = 'CollectionsSignals';

interface Instruments {
  readonly events: Counter;
  readonly recomputes: Counter;
  readonly versionChecks: Counter;
  readonly duration: Histogram;
}

/** {@link CollectionSignalsPort} on the platform meter; every series starts at 0 so the first failure shows. */
@Injectable()
export class OtelCollectionSignals implements CollectionSignalsPort, OnApplicationBootstrap {
  private cached: Instruments | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      const { events, recomputes, versionChecks } = this.instruments();
      for (const outcome of MEMBERSHIP_OUTCOMES) events.add(0, { outcome });
      for (const outcome of RECOMPUTE_OUTCOMES) recomputes.add(0, { outcome });
      for (const outcome of VERSION_CHECK_OUTCOMES) versionChecks.add(0, { outcome });
    });
  }

  membershipEvent(outcome: MembershipOutcome): void {
    quietly(() => {
      this.instruments().events.add(1, { outcome });
    });
  }

  recomputed(outcome: RecomputeOutcome, jobId: string, errorCode?: string): void {
    quietly(() => {
      this.instruments().recomputes.add(1, { outcome });
      if (outcome !== 'failed' && outcome !== 'dropped') return;
      const line = { event: `collections.recompute.${outcome}`, jobId, errorCode };
      Logger.warn(JSON.stringify(line), LOG_CONTEXT);
    });
  }

  versionCheck(outcome: VersionCheckOutcome): void {
    quietly(() => {
      this.instruments().versionChecks.add(1, { outcome });
    });
  }

  recomputeStore<T>(run: () => Promise<T>): Promise<T> {
    const started = Date.now();
    return trace.getTracer(PLATFORM_METER_NAME).startActiveSpan('collections.recompute_store', async (span) => {
      try {
        return await run();
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
        quietly(() => {
          this.instruments().duration.record((Date.now() - started) / 1000);
        });
      }
    });
  }

  private instruments(): Instruments {
    const meter = metrics.getMeter(PLATFORM_METER_NAME);
    this.cached ??= {
      events: meter.createCounter(MEMBERSHIP_EVENTS_METRIC, { description: 'Membership deliveries by outcome' }),
      recomputes: meter.createCounter(RECOMPUTE_METRIC, { description: 'Store reconciles by outcome' }),
      versionChecks: meter.createCounter(VERSION_CHECKS_METRIC, { description: 'Boot match version checks' }),
      duration: meter.createHistogram(RECOMPUTE_DURATION_METRIC, {
        unit: 's',
        advice: { explicitBucketBoundaries: [...RECOMPUTE_DURATION_BUCKETS_SECONDS] },
      }),
    };
    return this.cached;
  }
}
