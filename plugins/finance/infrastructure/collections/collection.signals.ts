import { quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, type Histogram, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import {
  COLLECTION_DURATION_BUCKETS_S,
  FINANCE_METER_NAME,
  FINANCE_METRICS,
  FINANCE_SPANS,
} from '../../domain/constants';
import {
  COLLECTION_OUTCOMES,
  type CollectionFacts,
  type CollectionOutcome,
  type CollectionSignals,
  type CollectionStep,
  type VoidedEndEffect,
  type VoidedEndFacts,
} from '../../domain/ports/collection-events.port';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Finance';
const COUNTED_OUTCOMES = [...COLLECTION_OUTCOMES, 'held-changed', 'parcel-end-unknown'] as const;
type CountedOutcome = (typeof COUNTED_OUTCOMES)[number];

class CollectionCommittedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly outcome: CollectionOutcome,
    readonly facts: CollectionFacts,
  ) {
    super();
  }
}

class CollectionTimedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly step: CollectionStep,
    readonly startedAt: number,
  ) {
    super();
  }
}

class EndVoidedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly effect: VoidedEndEffect,
    readonly facts: VoidedEndFacts,
  ) {
    super();
  }
}

@Injectable()
export class OtelCollectionSignals implements CollectionSignals, OnApplicationBootstrap {
  private collections: Counter | undefined;
  private duration: Histogram | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    for (const outcome of COUNTED_OUTCOMES) this.count(outcome, 0);
    this.events.ofType(CollectionCommittedEvent).subscribe(({ businessId, outcome, facts }) => {
      this.count(outcome);
      Logger.info(JSON.stringify({ event: `finance.collection.${outcome}`, businessId, ...facts }), LOG_CONTEXT);
    });
    this.events.ofType(CollectionTimedEvent).subscribe(({ step, startedAt }) => {
      this.time(step, startedAt);
    });
    this.events.ofType(EndVoidedEvent).subscribe(({ businessId, effect, facts }) => {
      Logger.info(JSON.stringify({ event: `finance.${effect}`, businessId, ...facts }), LOG_CONTEXT);
    });
  }

  traced<T extends { readonly isNew: boolean }>(
    tx: TenantScope,
    step: CollectionStep,
    work: () => Promise<T>,
  ): Promise<T> {
    const startedAt = performance.now();
    return trace.getTracer(FINANCE_METER_NAME).startActiveSpan(FINANCE_SPANS[step], async (span) => {
      try {
        const done = await work();
        if (done.isNew) await this.events.publish(new CollectionTimedEvent(contextOf(tx), step, startedAt));
        return done;
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    });
  }

  async done(tx: TenantScope, outcome: CollectionOutcome, facts: CollectionFacts): Promise<void> {
    await this.events.publish(new CollectionCommittedEvent(contextOf(tx), tx.businessId, outcome, facts));
  }

  async endVoided(tx: TenantScope, effect: VoidedEndEffect, facts: VoidedEndFacts): Promise<void> {
    await this.events.publish(new EndVoidedEvent(contextOf(tx), tx.businessId, effect, facts));
  }

  heldChanged({ businessId }: TenantScope, carrierAccountId: string): void {
    this.count('held-changed');
    Logger.info(
      JSON.stringify({ event: 'finance.collection.held-changed', businessId, carrierAccountId }),
      LOG_CONTEXT,
    );
  }

  parcelEndUnknown({ businessId }: TenantScope, codOrderIds: readonly string[]): void {
    this.count('parcel-end-unknown');
    Logger.warn(
      JSON.stringify({ event: 'finance.collection.parcel-end-unknown', businessId, codOrderIds }),
      LOG_CONTEXT,
    );
  }

  private time(step: CollectionStep, startedAt: number): void {
    quietly(() => {
      this.duration ??= metrics.getMeter(FINANCE_METER_NAME).createHistogram(FINANCE_METRICS.collectionDuration, {
        description: 'One payout recorded, opened with or undone, from its start to its commit',
        unit: 's',
        advice: { explicitBucketBoundaries: COLLECTION_DURATION_BUCKETS_S },
      });
      this.duration.record((performance.now() - startedAt) / 1000, { step });
    });
  }

  private count(outcome: CountedOutcome, times = 1): void {
    quietly(() => {
      this.collections ??= metrics
        .getMeter(FINANCE_METER_NAME)
        .createCounter(FINANCE_METRICS.collections, { description: 'Payouts of carriers, by what became of them' });
      this.collections.add(times, { outcome });
    });
  }
}
