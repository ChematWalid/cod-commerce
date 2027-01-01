import { OutboxService } from '@cod/plugin-platform-outbox';
import { DOMAIN_EVENT_NAMES, stockMovementRecordedPayloadSchema, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { eventItemName } from '../domain/movement';
import type { MovementEvents, RecordedMovement } from '../domain/ports/movement-recorder.port';

@Injectable()
export class MovementRecordedOutbox implements MovementEvents {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async recorded(scope: TenantScope, movement: RecordedMovement): Promise<void> {
    const { item, links, bucket, direction, quantity, unitCost, reason, isAlreadyPaid, productId } = movement;
    const payload = stockMovementRecordedPayloadSchema.parse({
      movementId: movement.id,
      storeId: item.storeId,
      itemType: 'variant',
      itemId: item.variantId,
      itemName: eventItemName(item.name),
      productId,
      bucket,
      direction,
      quantity,
      unitCost,
      reason,
      isAlreadyPaid,
      codOrderId: links.codOrderId ?? null,
      parcelId: links.parcelId ?? null,
      returnId: links.returnId ?? null,
      locationId: links.locationId ?? null,
      recordedAt: movement.recordedAt.toISOString(),
    });
    await this.outbox.add(scope, {
      topic: DOMAIN_EVENT_NAMES.StockMovementRecorded,
      aggregateId: item.variantId,
      storeId: item.storeId,
      payload,
    });
  }
}
