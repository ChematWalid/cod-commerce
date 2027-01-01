import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  type ParcelEndCorrectedPayload,
  parcelEndCorrectedPayloadSchema,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { VoidEndService } from '../../application/collections/void-end.service';
import { EndedParcelsAdapter } from '../ended-parcels.adapter';
import { FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_END_CORRECTED_CONSUMER = 'finance-end-corrected';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';
const SOURCE = 'end-corrected';

function heardOf({ topic, payload }: OutboxDelivery): ParcelEndCorrectedPayload {
  const { data } = parcelEndCorrectedPayloadSchema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return data;
}

@Injectable()
export class EndCorrectedConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly parcels: EndedParcelsAdapter,
    private readonly ends: VoidEndService,
    private readonly signals: FinanceEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: FINANCE_END_CORRECTED_CONSUMER,
      topics: ['parcel.end_corrected'],
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      const { endId, parcelId, codOrderId, storeId, from: end } = heardOf(delivery);
      const carrierAccountId = await this.parcels.carrierOf(scope, { parcelId, codOrderId, storeId });
      const outcome = await this.ends.apply(scope, { endId, parcelId, codOrderId, carrierAccountId, end });
      await this.signals.handled(scope, SOURCE, outcome);
    } catch (error: unknown) {
      this.signals.failed(SOURCE, delivery, error);
      throw error;
    }
  }
}
