import { OutboxService } from '@cod/plugin-platform-outbox';
import { carrierCollectionRecordedPayloadSchema, DOMAIN_EVENT_NAMES, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { NewCollection } from '../../domain/collections/collection';
import { differenceKindOf } from '../../domain/collections/difference';
import type { CollectionEvents } from '../../domain/ports/collection-events.port';

@Injectable()
export class CollectionRecordedOutbox implements CollectionEvents {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async recorded(tx: TenantScope, collectionId: string, collection: NewCollection): Promise<void> {
    const { carrierAccountId, walletId, coveredAmount, charges, expectedAmount, receivedAmount, difference } =
      collection;
    const payload = carrierCollectionRecordedPayloadSchema.parse({
      ...{ collectionId, carrierAccountId, walletId, coveredAmount, charges },
      ...{ expectedAmount, receivedAmount, difference, differenceCategory: differenceKindOf(collection.lines) },
      ...{ orderCount: collection.orders.length, isOpeningBalance: collection.isOpeningBalance },
      recordedAt: collection.createdAt.toISOString(),
    });
    await this.outbox.add(tx, {
      topic: DOMAIN_EVENT_NAMES.CarrierCollectionRecorded,
      aggregateId: collectionId,
      payload,
    });
  }
}
