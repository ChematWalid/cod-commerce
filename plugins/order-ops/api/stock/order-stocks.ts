import type { OrderStockView } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OrderStockService } from '../../application/order-stock.service';
import { OrderNotFoundError } from '../../domain/errors';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf } from '../request-body';

@Injectable()
export class OrderStocks {
  constructor(
    private readonly stocks: OrderStockService,
    private readonly stores: ActionStores,
  ) {}

  async stockOf(ctx: RequestContext, id: unknown): Promise<OrderStockView> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const withNumbers = (await this.stores.holdings(ctx, [P.stockView])).get(P.stockView);
    return this.stores.run(ctx, P.stockWarnings, (caller) =>
      this.stocks.stockOf(caller, orderId, (storeId) => withNumbers?.has(storeId) ?? false),
    );
  }
}
