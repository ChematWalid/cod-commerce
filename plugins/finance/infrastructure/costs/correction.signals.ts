import { quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { FINANCE_METER_NAME, FINANCE_METRICS } from '../../domain/constants';
import {
  CORRECTED_AMOUNTS,
  type CorrectedAmountFacts,
  type CorrectionSignals,
  type PastRateFacts,
} from '../../domain/ports/correction-signals.port';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Finance';
const COUNTED_KINDS = [...CORRECTED_AMOUNTS, 'exchange-rate'] as const;
type CountedKind = (typeof COUNTED_KINDS)[number];

class AmountCorrectedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly facts: CorrectedAmountFacts,
  ) {
    super();
  }
}

class PastRateChangedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly facts: PastRateFacts,
  ) {
    super();
  }
}

@Injectable()
export class OtelCorrectionSignals implements CorrectionSignals, OnApplicationBootstrap {
  private corrections: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    for (const kind of COUNTED_KINDS) this.count(kind, 0);
    this.events.ofType(AmountCorrectedEvent).subscribe(({ businessId, facts }) => {
      this.count(facts.kind);
      Logger.info(JSON.stringify({ event: 'finance.expense.corrected', businessId, ...facts }), LOG_CONTEXT);
    });
    this.events.ofType(PastRateChangedEvent).subscribe(({ businessId, facts }) => {
      this.count('exchange-rate');
      Logger.info(JSON.stringify({ event: 'finance.rate.changed_in_past', businessId, ...facts }), LOG_CONTEXT);
    });
  }

  async amountCorrected(tx: TenantScope, facts: CorrectedAmountFacts): Promise<void> {
    await this.events.publish(new AmountCorrectedEvent(contextOf(tx), tx.businessId, facts));
  }

  async pastRateChanged(tx: TenantScope, facts: PastRateFacts): Promise<void> {
    await this.events.publish(new PastRateChangedEvent(contextOf(tx), tx.businessId, facts));
  }

  private count(kind: CountedKind, times = 1): void {
    quietly(() => {
      this.corrections ??= metrics.getMeter(FINANCE_METER_NAME).createCounter(FINANCE_METRICS.corrections, {
        description:
          'Booked costs, salaries and ad spend corrected, and exchange rates changed for a past day, by kind',
      });
      this.corrections.add(times, { kind });
    });
  }
}
