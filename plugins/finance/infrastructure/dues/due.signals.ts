import { type DueEntryKind, type DueKind, quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { FINANCE_METER_NAME, FINANCE_METRICS } from '../../domain/constants';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Finance';

export interface DueEntryFacts {
  readonly kind: DueKind;
  readonly entry: DueEntryKind;
  readonly dueId: string;
  readonly entryId: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly returnId: string | null;
  readonly amount: number | null;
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
    this.events.ofType(DueEntryCommittedEvent).subscribe(({ businessId, facts }) => {
      this.count(facts);
      Logger.info(JSON.stringify({ event: 'finance.due_entry', businessId, ...facts }), LOG_CONTEXT);
    });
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
