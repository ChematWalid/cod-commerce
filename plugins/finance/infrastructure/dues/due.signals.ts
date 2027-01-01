import { type DueEntryKind, type DueKind, quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { FINANCE_METER_NAME, FINANCE_METRICS } from '../../domain/constants';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Finance';

export interface DueFacts {
  readonly kind: DueKind;
  readonly dueId: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly returnId: string | null;
}

export interface DueEntryFacts extends DueFacts {
  readonly entry: DueEntryKind;
  readonly entryId: string;
  readonly amount: number | null;
}

class DueOpenedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly facts: DueFacts,
  ) {
    super();
  }
}

class DueEntryCommittedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly facts: DueEntryFacts,
  ) {
    super();
  }
}

@Injectable()
export class DueSignals implements OnApplicationBootstrap {
  private entries: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    this.events.ofType(DueOpenedEvent).subscribe(({ businessId, facts }) => {
      Logger.info(JSON.stringify({ event: 'finance.due.opened', businessId, ...facts }), LOG_CONTEXT);
    });
    this.events.ofType(DueEntryCommittedEvent).subscribe(({ businessId, facts }) => {
      this.count(facts);
      Logger.info(JSON.stringify({ event: 'finance.due.entry_recorded', businessId, ...facts }), LOG_CONTEXT);
    });
  }

  async opened(tx: TenantScope, facts: DueFacts): Promise<void> {
    await this.events.publish(new DueOpenedEvent(contextOf(tx), tx.businessId, facts));
  }

  async recorded(tx: TenantScope, facts: DueEntryFacts): Promise<void> {
    await this.events.publish(new DueEntryCommittedEvent(contextOf(tx), tx.businessId, facts));
  }

  private count({ kind, entry }: DueEntryFacts): void {
    quietly(() => {
      this.entries ??= metrics
        .getMeter(FINANCE_METER_NAME)
        .createCounter(FINANCE_METRICS.dueEntries, { description: 'Entries of refunds and compensations, by kind' });
      this.entries.add(1, { kind, entry });
    });
  }
}
