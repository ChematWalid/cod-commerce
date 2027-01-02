import { quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS } from '../domain/constants';
import { CountTelemetry } from '../domain/ports/count-telemetry.port';
import type { JournalledMovement, MovementEvents } from '../domain/ports/movement-recorder.port';
import { contextOf } from './scope-context';

const LOG_CONTEXT = 'Inventory';

class MovementCommittedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly movement: JournalledMovement,
  ) {
    super();
  }
}

@Injectable()
export class InventorySignals implements MovementEvents, OnApplicationBootstrap {
  private movements: Counter | undefined;

  constructor(
    private readonly events: EventBus,
    private readonly counts: CountTelemetry,
  ) {}

  onApplicationBootstrap(): void {
    this.events.ofType(MovementCommittedEvent).subscribe(({ businessId, movement }) => {
      this.tell(businessId, movement);
      if (movement.productId !== null) this.counts.answered(businessId, movement);
    });
  }

  async recorded(scope: TenantScope, movement: JournalledMovement): Promise<void> {
    await this.events.publish(new MovementCommittedEvent(contextOf(scope), scope.businessId, movement));
  }

  private tell(businessId: string, movement: JournalledMovement): void {
    const { id, item, links, reason, bucket, direction, quantity, corrects } = movement;
    quietly(() => {
      this.movements ??= metrics.getMeter(INVENTORY_METER_NAME).createCounter(INVENTORY_METRICS.stockMovements, {
        description: 'Stock movements, by item, reason and direction',
      });
      this.movements.add(1, { item: 'packagingId' in item ? 'package' : 'variant', reason, direction });
    });
    const { storeId } = item;
    const moved = 'packagingId' in item ? { packagingId: item.packagingId } : { variantId: item.variantId };
    const correction = { correctsMovementId: corrects?.movementId, correctedUnits: corrects?.units };
    const change = { ...links, reason, bucket, direction, quantity, ...correction };
    const facts = { businessId, storeId, ...moved, movementId: id, ...change };
    Logger.info(JSON.stringify({ event: 'inventory.movement', ...facts }), LOG_CONTEXT);
  }
}
