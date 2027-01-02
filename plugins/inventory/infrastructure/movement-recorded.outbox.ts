import { OutboxService } from '@cod/plugin-platform-outbox';
import {
  correctedStockEntryTextOf,
  DOMAIN_EVENT_NAMES,
  stockMovementRecordedPayloadSchema,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { eventItemName } from '../domain/movement';
import type {
  CorrectedEntry,
  ItemRef,
  JournalledMovement,
  MovementEvents,
  PackagingRef,
} from '../domain/ports/movement-recorder.port';

const identityOf = (item: ItemRef | PackagingRef) =>
  'packagingId' in item
    ? ({ itemType: 'package', itemId: item.packagingId } as const)
    : ({ itemType: 'variant', itemId: item.variantId } as const);

const correctedTextOf = ({ recordedAt, ...entry }: CorrectedEntry): string =>
  correctedStockEntryTextOf({ ...entry, recordedAt: recordedAt.toISOString() });

@Injectable()
export class MovementRecordedOutbox implements MovementEvents {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async recorded(scope: TenantScope, movement: JournalledMovement): Promise<void> {
    const { item, links, bucket, direction, quantity, unitCost, reason, isAlreadyPaid, productId } = movement;
    const { corrects = null } = movement;
    const { itemType, itemId } = identityOf(item);
    const payload = {
      movementId: movement.id,
      storeId: item.storeId,
      itemType,
      itemId,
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
      corrects: corrects === null ? null : correctedTextOf(corrects),
      recordedAt: movement.recordedAt.toISOString(),
    };
    stockMovementRecordedPayloadSchema.parse(payload);
    await this.outbox.add(scope, {
      topic: DOMAIN_EVENT_NAMES.StockMovementRecorded,
      aggregateId: itemId,
      storeId: item.storeId,
      payload,
    });
  }
}
