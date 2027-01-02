import { quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { type Counter, type Histogram, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import {
  ARCHIVES_REFUSED_METRIC,
  HOST_INVALIDATION_FAILURES_METRIC,
  HOST_RESOLUTIONS_METRIC,
  RESOLVE_HOST_BUCKETS_SECONDS,
  RESOLVE_HOST_DURATION_METRIC,
  SNOWFLAKE_LEASE_EVENTS_METRIC,
  STORE_REFUSALS_METRIC,
  TENANCY_METER_NAME,
} from '../domain/constants';
import {
  LEASE_EVENTS,
  type LeaseEvent,
  REFUSAL_REASONS,
  RESOLUTION_TIERS,
  type RefusedArchive,
  type ResolutionTier,
  type TenancySignalsPort,
} from '../domain/ports/tenancy-signals.port';

const LOG_CONTEXT = 'Tenancy';

interface Instruments {
  readonly resolutions: Counter;
  readonly leases: Counter;
  readonly invalidations: Counter;
  readonly refusals: Counter;
  readonly archivesRefused: Counter;
  readonly duration: Histogram;
}

/** {@link TenancySignalsPort} on the platform meter; every series starts at 0 so the first failure shows. */
@Injectable()
export class OtelTenancySignals implements TenancySignalsPort, OnApplicationBootstrap {
  private cached: Instruments | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      const { resolutions, leases, invalidations, refusals } = this.instruments();
      for (const tier of RESOLUTION_TIERS) resolutions.add(0, { tier });
      for (const event of LEASE_EVENTS) leases.add(0, { event });
      for (const reason of REFUSAL_REASONS) refusals.add(0, { reason });
      invalidations.add(0);
    });
  }

  resolved(tier: ResolutionTier): void {
    quietly(() => {
      this.instruments().resolutions.add(1, { tier });
    });
  }

  lookUp<T>(run: () => Promise<T>): Promise<T> {
    const started = Date.now();
    return trace.getTracer(TENANCY_METER_NAME).startActiveSpan('tenancy.resolve_host', async (span) => {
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

  leaseEvent(event: LeaseEvent): void {
    quietly(() => {
      this.instruments().leases.add(1, { event });
    });
  }

  invalidationFailed(): void {
    quietly(() => {
      this.instruments().invalidations.add(1);
    });
  }

  archiveRefused({ businessId, storeId, code }: RefusedArchive): void {
    Logger.info(JSON.stringify({ event: 'tenancy.store_archive_refused', businessId, storeId, code }), LOG_CONTEXT);
    quietly(() => {
      this.instruments().archivesRefused.add(1, { reason: code });
    });
  }

  private instruments(): Instruments {
    const meter = metrics.getMeter(TENANCY_METER_NAME);
    this.cached ??= {
      resolutions: meter.createCounter(HOST_RESOLUTIONS_METRIC, { description: 'Host resolutions by the tier' }),
      leases: meter.createCounter(SNOWFLAKE_LEASE_EVENTS_METRIC, { description: 'Snowflake worker id lease events' }),
      invalidations: meter.createCounter(HOST_INVALIDATION_FAILURES_METRIC, {
        description: 'Failed steps of a host invalidation',
      }),
      refusals: meter.createCounter(STORE_REFUSALS_METRIC, {
        description: 'Storefront calls refused for want of a signed, active store',
      }),
      archivesRefused: meter.createCounter(ARCHIVES_REFUSED_METRIC, {
        description: 'Archives of a store refused, by the code of the reason',
      }),
      duration: meter.createHistogram(RESOLVE_HOST_DURATION_METRIC, {
        unit: 's',
        advice: { explicitBucketBoundaries: [...RESOLVE_HOST_BUCKETS_SECONDS] },
      }),
    };
    return this.cached;
  }
}
