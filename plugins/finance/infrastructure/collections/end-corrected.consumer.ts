import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  payloadOf,
} from '@cod/plugin-platform-outbox';
import { type ParcelEndCorrectedPayload, parcelEndCorrectedPayloadSchema, type TenantScope } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { VoidEndService } from '../../application/collections/void-end.service';
import { EndedParcelsAdapter } from '../ended-parcels.adapter';
import { FINANCE_EVENTS_QUEUE, handleFinanceEvent } from '../finance-event.handling';
import { type FinanceEventOutcome, FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_END_CORRECTED_CONSUMER = 'finance-end-corrected';
const SOURCE = 'end-corrected';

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
      queue: FINANCE_EVENTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const heard = { signals: this.signals, source: SOURCE, delivery, scope } as const;
    return handleFinanceEvent(heard, () => this.voided(payloadOf(parcelEndCorrectedPayloadSchema, delivery), scope));
  }

  private async voided(corrected: ParcelEndCorrectedPayload, scope: TenantScope): Promise<FinanceEventOutcome> {
    const { endId, parcelId, codOrderId, storeId, from: end } = corrected;
    const carrierAccountId = await this.parcels.carrierOf(scope, { parcelId, codOrderId, storeId });
    return this.ends.apply(scope, { endId, parcelId, codOrderId, carrierAccountId, end });
  }
}
