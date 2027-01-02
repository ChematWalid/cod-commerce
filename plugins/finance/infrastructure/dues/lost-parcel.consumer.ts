import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  payloadOf,
} from '@cod/plugin-platform-outbox';
import {
  type OutboxTopic,
  parcelEndCorrectedPayloadSchema,
  parcelStatusChangedPayloadSchema,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { LostParcelService } from '../../application/dues/lost-parcel.service';
import { EndedParcelsAdapter } from '../ended-parcels.adapter';
import { FINANCE_EVENTS_QUEUE, handleFinanceEvent } from '../finance-event.handling';
import { type FinanceEventOutcome, FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_LOST_PARCEL_CONSUMER = 'finance-lost-parcel';
const SOURCE = 'lost-parcel';
const END_CORRECTED: OutboxTopic = 'parcel.end_corrected';

@Injectable()
export class LostParcelConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly parcels: EndedParcelsAdapter,
    private readonly compensations: LostParcelService,
    private readonly signals: FinanceEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: FINANCE_LOST_PARCEL_CONSUMER,
      topics: ['parcel.status_changed', END_CORRECTED],
      queue: FINANCE_EVENTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const heard = { signals: this.signals, source: SOURCE, delivery, scope } as const;
    return handleFinanceEvent(heard, () =>
      delivery.topic === END_CORRECTED ? this.corrected(delivery, scope) : this.moved(delivery, scope),
    );
  }

  private async moved(delivery: OutboxDelivery, scope: TenantScope): Promise<FinanceEventOutcome> {
    const { to, at, parcelId, codOrderId, storeId, endId } = payloadOf(parcelStatusChangedPayloadSchema, delivery);
    if (to !== 'lost') return 'ignored';
    const lost = await this.parcels.lost(scope, { parcelId, codOrderId, storeId, endId, lostAt: new Date(at) });
    return lost === null ? 'ignored' : this.compensations.open(scope, lost);
  }

  private async corrected(delivery: OutboxDelivery, scope: TenantScope): Promise<FinanceEventOutcome> {
    const { from, endId, recordedAt, endedAt, ...named } = payloadOf(parcelEndCorrectedPayloadSchema, delivery);
    if (from !== 'lost') return 'ignored';
    const { parcelId, codOrderId, storeId } = named;
    const carrierAccountId = await this.parcels.carrierOf(scope, { parcelId, codOrderId, storeId });
    const lost = { endId, parcelId, codOrderId, storeId, carrierAccountId, lostAt: new Date(endedAt) };
    return this.compensations.reverse(scope, lost, new Date(recordedAt));
  }
}
