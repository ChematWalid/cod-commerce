import { quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS } from '../../domain/constants';
import type { PackagingTelemetry } from '../../domain/ports/packaging.port';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Inventory';

class PackagingLowEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly facts: Readonly<Record<string, unknown>>,
  ) {
    super();
  }
}

@Injectable()
export class PackagingSignals implements PackagingTelemetry, OnApplicationBootstrap {
  private low: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    this.events.ofType(PackagingLowEvent).subscribe(({ facts }) => {
      quietly(() => {
        this.low ??= metrics
          .getMeter(INVENTORY_METER_NAME)
          .createCounter(INVENTORY_METRICS.packagingLow, { description: 'Packagings that reached their low level' });
        this.low.add(1);
      });
      Logger.info(JSON.stringify({ event: 'inventory.packaging_low', ...facts }), LOG_CONTEXT);
    });
  }

  async becameLow(...[{ scope, storeId }, packaging]: Parameters<PackagingTelemetry['becameLow']>): Promise<void> {
    const { id: packagingId, availableQty: available, lowQuantity } = packaging;
    const facts = { businessId: scope.businessId, storeId, packagingId, available, lowQuantity };
    await this.events.publish(new PackagingLowEvent(contextOf(scope), facts));
  }
}
