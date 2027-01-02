import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { describeFailure, quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { FINANCE_FAILURE_MAX_LENGTH, FINANCE_METER_NAME, FINANCE_METRICS } from '../domain/constants';
import { contextOf } from './scope-context';

const LOG_CONTEXT = 'Finance';

const SOURCES = [
  'stock-purchase',
  'stock-correction',
  'refund-due',
  'lost-parcel',
  'return-fee',
  'end-corrected',
  'salary-paid',
] as const;
const OUTCOMES = ['posted', 'repeated', 'ignored', 'failed'] as const;
export type FinanceEventSource = (typeof SOURCES)[number];
export type FinanceEventOutcome = (typeof OUTCOMES)[number];

interface HandledEvent {
  readonly businessId: string;
  readonly source: FinanceEventSource;
  readonly outcome: FinanceEventOutcome;
  readonly paymentId: string | undefined;
}

class FinanceEventHandledEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly handled: HandledEvent,
  ) {
    super();
  }
}

@Injectable()
export class FinanceEventSignals implements OnApplicationBootstrap {
  private events: Counter | undefined;

  constructor(private readonly bus: EventBus) {}

  onApplicationBootstrap(): void {
    for (const source of SOURCES) for (const outcome of OUTCOMES) this.count(source, outcome, 0);
    this.bus.ofType(FinanceEventHandledEvent).subscribe(({ handled: { businessId, source, outcome, paymentId } }) => {
      this.count(source, outcome);
      if (paymentId === undefined) return;
      Logger.info(JSON.stringify({ event: 'finance.salary.handled', businessId, paymentId, outcome }), LOG_CONTEXT);
    });
  }

  async handled(
    tx: TenantScope,
    source: FinanceEventSource,
    outcome: FinanceEventOutcome,
    paymentId?: string,
  ): Promise<void> {
    await this.bus.publish(
      new FinanceEventHandledEvent(contextOf(tx), { businessId: tx.businessId, source, outcome, paymentId }),
    );
  }

  failed(source: FinanceEventSource, delivery: OutboxDelivery, error: unknown): void {
    this.count(source, 'failed');
    const { topic, businessId, outboxId, aggregateId } = delivery;
    const failure = describeFailure(error, FINANCE_FAILURE_MAX_LENGTH);
    const facts = { source, topic, businessId, outboxId, aggregateId, failure };
    Logger.error(JSON.stringify({ event: 'finance.event.failed', ...facts }), LOG_CONTEXT);
  }

  private count(source: FinanceEventSource, outcome: FinanceEventOutcome, times = 1): void {
    quietly(() => {
      this.events ??= metrics
        .getMeter(FINANCE_METER_NAME)
        .createCounter(FINANCE_METRICS.events, { description: 'Events finance heard, by source and outcome' });
      this.events.add(times, { source, outcome });
    });
  }
}
