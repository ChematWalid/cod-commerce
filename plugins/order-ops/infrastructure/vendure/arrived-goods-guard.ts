import { CodOrderReader } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  type FulfillmentTransitionData,
  Logger,
  type Order,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { OrderMoveRecorder } from './order-move-recorder';
import { lockOrderRow } from './vendure-order-rows';

@Injectable()
export class ArrivedGoodsGuard {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly orders: OrderMoveRecorder,
    private readonly reader: CodOrderReader,
  ) {}

  async refusalOf(
    toState: string,
    { ctx, fulfillment, orders }: FulfillmentTransitionData,
  ): Promise<string | undefined> {
    if (toState !== 'Cancelled') return undefined;
    for (const order of orders) {
      const businessId = await this.businessWhoseGoodsArrived(ctx, order);
      if (businessId === null) continue;
      const ids = { businessId, orderId: String(order.id), fulfilmentId: String(fulfillment.id) };
      Logger.warn(JSON.stringify({ event: 'order_ops.fulfilment_cancel_refused', ...ids }), ArrivedGoodsGuard.name);
      return ORDER_OPS_ERROR_CODES.GOODS_ARRIVED;
    }
    return undefined;
  }

  private async businessWhoseGoodsArrived(ctx: RequestContext, order: Order): Promise<string | null> {
    await lockOrderRow(this.connection, ctx, order.id);
    const store = await this.orders.storeOf(ctx, order);
    if (store === null) return null;
    const { businessId } = store.scope;
    const place = await this.reader.goodsPlaceOf(
      new RequestTenantScope(ctx, toBusinessId(businessId)),
      String(order.id),
    );
    return place === null || place === 'away' ? null : businessId;
  }
}
