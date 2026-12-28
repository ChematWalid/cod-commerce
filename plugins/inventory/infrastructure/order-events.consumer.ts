import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  orderDispatchedPayloadSchema,
  orderFulfilmentChangedPayloadSchema,
  orderStatusChangedPayloadSchema,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type HeardOrder, OrderStockSync } from '../application/order-stock-sync.service';
import { STOCK_EVENT_TOPICS } from '../domain/constants';
import { StockEventSignals } from './stock-event.signals';

export const INVENTORY_ORDERS_CONSUMER = 'inventory-orders';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';

function factsOf({ topic, payload }: OutboxDelivery) {
  if (topic === 'order.dispatched') {
    const { data } = orderDispatchedPayloadSchema.safeParse(payload);
    return data && { ...data, at: data.dispatchedAt };
  }
  if (topic === 'order.canceled') return orderStatusChangedPayloadSchema.safeParse(payload).data;
  return orderFulfilmentChangedPayloadSchema.safeParse(payload).data;
}

function heardOrderOf(delivery: OutboxDelivery): HeardOrder {
  const facts = factsOf(delivery);
  if (facts === undefined) throw new OutboxParkError(`the ${delivery.topic} delivery is malformed`);
  return { codOrderId: facts.codOrderId, storeId: facts.storeId, at: new Date(facts.at) };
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
      await this.stock.sync(scope, heardOrderOf(delivery));
    } catch (error: unknown) {
      this.signals.failed(delivery, error);
      throw error;
    }
  }
}
