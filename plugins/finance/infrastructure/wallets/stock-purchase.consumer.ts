import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import { type QueueName, stockMovementRecordedPayloadSchema, type TenantScope } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import { type HeardMovement, purchaseOf } from '../../domain/wallets/stock-purchase';
import { FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_STOCK_PURCHASE_CONSUMER = 'finance-stock-purchase';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';
const SOURCE = 'stock-purchase';

const heardMovementSchema = stockMovementRecordedPayloadSchema.extend({ reason: z.string() });

function heardOf({ topic, payload }: OutboxDelivery): HeardMovement {
  const { data } = heardMovementSchema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return data;
}

@Injectable()
export class StockPurchaseConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly purchases: PostStockPurchaseService,
    private readonly signals: FinanceEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: FINANCE_STOCK_PURCHASE_CONSUMER,
      topics: ['stock.movement_recorded'],
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      const purchase = purchaseOf(heardOf(delivery));
      const outcome = purchase === null ? 'ignored' : await this.purchases.post(scope, purchase);
      await this.signals.handled(scope, SOURCE, outcome);
    } catch (error: unknown) {
      this.signals.failed(SOURCE, delivery, error);
      throw error;
    }
  }
}
