import { StockRowLocks, stockUnitsOf } from '@cod/plugin-order-intake';
import { Injectable } from '@nestjs/common';
import { type FulfillmentTransitionData, idsAreEqual } from '@vendure/core';

export const STATES_ENTERED_WITH_A_STOCK_MOVE: ReadonlySet<string> = new Set(['Pending', 'Cancelled']);

@Injectable()
export class FulfilmentStockQueue {
  constructor(private readonly rows: StockRowLocks) {}

  async joinFor(toState: string, { ctx, fulfillment, orders }: FulfillmentTransitionData): Promise<void> {
    if (!STATES_ENTERED_WITH_A_STOCK_MOVE.has(toState)) return;
    const orderLines = orders.flatMap(({ lines }) => lines);
    const lines = fulfillment.lines.flatMap(({ orderLineId, quantity }) =>
      orderLines
        .filter(({ id }) => idsAreEqual(id, orderLineId))
        .map(({ productVariantId }) => ({ productVariantId, quantity })),
    );
    await this.rows.lockForOrder(ctx, stockUnitsOf({ lines }).keys());
  }
}
