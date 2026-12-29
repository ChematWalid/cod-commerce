import { quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, type RequestContext, VendureEvent } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS } from '../domain/constants';
import { type SaleState, type SellableChange, saleStateEntered } from '../domain/sellable';
import { contextOf } from './scope-context';

class SaleStatesEnteredEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly entered: readonly SaleState[],
  ) {
    super();
  }
}

@Injectable()
export class SoldOutSignals implements OnApplicationBootstrap {
  private changed: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    this.events.ofType(SaleStatesEnteredEvent).subscribe(({ entered }) => {
      for (const to of entered) this.count(to);
    });
  }

  async stockChanged(scope: TenantScope, changes: readonly SellableChange[]): Promise<void> {
    const entered = changes.map(saleStateEntered).filter((state) => state !== null);
    if (entered.length > 0) await this.events.publish(new SaleStatesEnteredEvent(contextOf(scope), entered));
  }

  private count(to: SaleState): void {
    quietly(() => {
      this.changed ??= metrics.getMeter(INVENTORY_METER_NAME).createCounter(INVENTORY_METRICS.soldOutChanged, {
        description: 'Counted variants whose units for sale ran out or came back, by what they became',
      });
      this.changed.add(1, { to });
    });
  }
}
