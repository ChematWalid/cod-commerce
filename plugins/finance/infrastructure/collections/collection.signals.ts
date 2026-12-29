import { quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { FINANCE_METER_NAME, FINANCE_METRICS, FINANCE_SPANS } from '../../domain/constants';
import type {
  CollectionFacts,
  CollectionOutcome,
  CollectionSignals,
  CollectionStep,
} from '../../domain/ports/collection-events.port';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Finance';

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

@Injectable()
export class OtelCollectionSignals implements CollectionSignals, OnApplicationBootstrap {
  private collections: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    this.events.ofType(CollectionCommittedEvent).subscribe(({ businessId, outcome, facts }) => {
      this.count(outcome);
      Logger.info(JSON.stringify({ event: `finance.collection.${outcome}`, businessId, ...facts }), LOG_CONTEXT);
    });
  }

  traced<T>(step: CollectionStep, work: () => Promise<T>): Promise<T> {
    return trace.getTracer(FINANCE_METER_NAME).startActiveSpan(FINANCE_SPANS[step], async (span) => {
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

  async done(tx: TenantScope, outcome: CollectionOutcome, facts: CollectionFacts): Promise<void> {
    await this.events.publish(new CollectionCommittedEvent(contextOf(tx), tx.businessId, outcome, facts));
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

  private count(outcome: CollectionOutcome | 'held-changed' | 'parcel-end-unknown'): void {
    quietly(() => {
      this.collections ??= metrics
        .getMeter(FINANCE_METER_NAME)
        .createCounter(FINANCE_METRICS.collections, { description: 'Payouts of carriers, by what became of them' });
      this.collections.add(1, { outcome });
    });
  }
}
