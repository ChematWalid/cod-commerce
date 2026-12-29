import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  type ParcelStatusChangedPayload,
  parcelStatusChangedPayloadSchema,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type FeePosting, PostReturnFeeService } from '../../application/charges/post-return-fee.service';
import { EndedParcelsAdapter } from '../ended-parcels.adapter';
import { FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_RETURN_FEE_CONSUMER = 'finance-return-fee';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';
const SOURCE = 'return-fee';

function heardOf({ topic, payload }: OutboxDelivery): ParcelStatusChangedPayload {
  const { data } = parcelStatusChangedPayloadSchema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return data;
}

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
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      await this.signals.handled(scope, SOURCE, await this.charged(heardOf(delivery), scope));
    } catch (error: unknown) {
      this.signals.failed(SOURCE, delivery, error);
      throw error;
    }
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
