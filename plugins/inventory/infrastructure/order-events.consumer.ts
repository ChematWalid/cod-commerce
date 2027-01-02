import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  isParcelEnd,
  orderDispatchedPayloadSchema,
  orderFulfilmentChangedPayloadSchema,
  orderOutcomePayloadSchema,
  orderStatusChangedPayloadSchema,
  parcelEndCorrectedPayloadSchema,
  parcelStatusChangedPayloadSchema,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { INVENTORY_SPANS, STOCK_EVENT_TOPICS } from '../domain/constants';
import type { StockedOrder } from '../domain/ports/order-stock.port';
import { StockEventSignals } from './stock-event.signals';
import { traced } from './traced';

export const INVENTORY_ORDERS_CONSUMER = 'inventory-orders';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';

function factsOf({ topic, payload }: OutboxDelivery) {
  if (topic === 'order.dispatched') return orderDispatchedPayloadSchema.safeParse(payload).data;
  if (topic === 'order.canceled') return orderStatusChangedPayloadSchema.safeParse(payload).data;
  if (topic === 'order.delivered' || topic === 'order.returned')
    return orderOutcomePayloadSchema.safeParse(payload).data;
  if (topic === 'order.fulfilment_changed') return orderFulfilmentChangedPayloadSchema.safeParse(payload).data;
  if (topic === 'parcel.end_corrected') return parcelEndCorrectedPayloadSchema.safeParse(payload).data;
  return parcelEndOf(payload);
}

function parcelEndOf(payload: OutboxDelivery['payload']) {
  const { data } = parcelStatusChangedPayloadSchema.safeParse(payload);
  return data === undefined || isParcelEnd(data.to) ? data : null;
}

function heardOrderOf(delivery: OutboxDelivery): StockedOrder | null {
  const facts = factsOf(delivery);
  if (facts === null) return null;
  if (facts === undefined) throw new OutboxParkError(`the ${delivery.topic} delivery is malformed`);
  return { codOrderId: facts.codOrderId, storeId: facts.storeId };
}

@Injectable()
export class OrderEventsConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly stock: OrderStockSync,
    private readonly signals: StockEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: INVENTORY_ORDERS_CONSUMER,
      topics: STOCK_EVENT_TOPICS,
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      const order = heardOrderOf(delivery);
      if (order !== null) await traced(INVENTORY_SPANS.sync, () => this.stock.sync(scope, order));
    } catch (error: unknown) {
      this.signals.failed(delivery, error);
      throw error;
    }
  }
}
