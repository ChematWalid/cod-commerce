import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  type OutboxTopic,
  parcelEndCorrectedPayloadSchema,
  parcelStatusChangedPayloadSchema,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { z } from 'zod';
import { LostParcelService } from '../../application/dues/lost-parcel.service';
import { EndedParcelsAdapter } from '../ended-parcels.adapter';
import { type FinanceEventOutcome, FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_LOST_PARCEL_CONSUMER = 'finance-lost-parcel';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';
const SOURCE = 'lost-parcel';
const END_CORRECTED: OutboxTopic = 'parcel.end_corrected';

function heardIn<T>(schema: z.ZodType<T>, { topic, payload }: OutboxDelivery): T {
  const { data } = schema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return data;
}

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
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      const isCorrection = delivery.topic === END_CORRECTED;
      const outcome = await (isCorrection ? this.corrected(delivery, scope) : this.moved(delivery, scope));
      await this.signals.handled(scope, SOURCE, outcome);
    } catch (error: unknown) {
      this.signals.failed(SOURCE, delivery, error);
      throw error;
    }
  }

  private async moved(delivery: OutboxDelivery, scope: TenantScope): Promise<FinanceEventOutcome> {
    const { to, at, parcelId, codOrderId, storeId, endId } = heardIn(parcelStatusChangedPayloadSchema, delivery);
    if (to !== 'lost') return 'ignored';
    const lost = await this.parcels.lost(scope, { parcelId, codOrderId, storeId, endId, lostAt: new Date(at) });
    return lost === null ? 'ignored' : this.compensations.open(scope, lost);
  }

  private async corrected(delivery: OutboxDelivery, scope: TenantScope): Promise<FinanceEventOutcome> {
    const { from, endId, recordedAt, endedAt, ...named } = heardIn(parcelEndCorrectedPayloadSchema, delivery);
    if (from !== 'lost') return 'ignored';
    const { parcelId, codOrderId, storeId } = named;
    const carrierAccountId = await this.parcels.carrierOf(scope, { parcelId, codOrderId, storeId });
    const lost = { endId, parcelId, codOrderId, storeId, carrierAccountId, lostAt: new Date(endedAt) };
    return this.compensations.reverse(scope, lost, new Date(recordedAt));
  }
}
