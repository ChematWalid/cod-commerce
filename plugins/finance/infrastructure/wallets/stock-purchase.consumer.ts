import { type OutboxConsumer, OutboxConsumerRegistry, type OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { TenantScope } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import { purchaseOf } from '../../domain/wallets/stock-purchase';
import { FINANCE_EVENTS_QUEUE, handleFinanceEvent } from '../finance-event.handling';
import { FinanceEventSignals } from '../finance-event.signals';
import { heardMovementOf } from './heard-movement';

export const FINANCE_STOCK_PURCHASE_CONSUMER = 'finance-stock-purchase';
const SOURCE = 'stock-purchase';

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
      queue: FINANCE_EVENTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const heard = { signals: this.signals, source: SOURCE, delivery, scope } as const;
    return handleFinanceEvent(heard, async () => {
      const purchase = purchaseOf(heardMovementOf(delivery));
      return purchase === null ? 'ignored' : this.purchases.post(scope, purchase);
    });
  }
}
