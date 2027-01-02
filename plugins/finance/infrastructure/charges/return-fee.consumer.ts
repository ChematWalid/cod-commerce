import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  payloadOf,
} from '@cod/plugin-platform-outbox';
import { type ParcelStatusChangedPayload, parcelStatusChangedPayloadSchema, type TenantScope } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type FeePosting, PostReturnFeeService } from '../../application/charges/post-return-fee.service';
import { EndedParcelsAdapter } from '../ended-parcels.adapter';
import { FINANCE_EVENTS_QUEUE, handleFinanceEvent } from '../finance-event.handling';
import { FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_RETURN_FEE_CONSUMER = 'finance-return-fee';
const SOURCE = 'return-fee';

@Injectable()
export class ReturnFeeConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly parcels: EndedParcelsAdapter,
    private readonly fees: PostReturnFeeService,
    private readonly signals: FinanceEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: FINANCE_RETURN_FEE_CONSUMER,
      topics: ['parcel.status_changed'],
      queue: FINANCE_EVENTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const heard = { signals: this.signals, source: SOURCE, delivery, scope } as const;
    return handleFinanceEvent(heard, () => this.charged(payloadOf(parcelStatusChangedPayloadSchema, delivery), scope));
  }

  private async charged(moved: ParcelStatusChangedPayload, scope: TenantScope): Promise<FeePosting> {
    if (moved.to !== 'returned') return 'ignored';
    const { parcelId, codOrderId, storeId, endId, at } = moved;
    const parcel = await this.parcels.returned(scope, {
      ...{ parcelId, codOrderId, storeId, endId },
      returnedAt: new Date(at),
    });
    return parcel === null ? 'ignored' : this.fees.post(scope, parcel);
  }
}
