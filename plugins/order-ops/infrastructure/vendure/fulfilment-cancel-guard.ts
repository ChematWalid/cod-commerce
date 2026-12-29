import { CodOrderReader } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  type Fulfillment,
  type FulfillmentTransitionData,
  Logger,
  type Order,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { RegisteredLiveParcels } from '../live-parcel.registry';
import { OrderMoveRecorder } from './order-move-recorder';
import { fulfilmentStateOf, lockOrderRow } from './vendure-order-rows';

@Injectable()
export class FulfilmentCancelGuard {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly orders: OrderMoveRecorder,
    private readonly reader: CodOrderReader,
    private readonly parcels: RegisteredLiveParcels,
  ) {}

  async refusalOf(
    toState: string,
    { ctx, fulfillment, orders }: FulfillmentTransitionData,
  ): Promise<string | undefined> {
    if (toState !== 'Cancelled') return undefined;
    for (const order of orders) {
      await lockOrderRow(this.connection, ctx, order.id);
      const scope = await this.scopeOf(ctx, order);
      if (scope === null) continue;
      const orderId = String(order.id);
      const code = (await this.hasMoved(ctx, fulfillment))
        ? C.SHIPMENT_CHANGED
        : await this.goodsRefusal(scope, orderId, fulfillment);
      if (code === undefined) continue;
      const ids = { businessId: String(scope.businessId), orderId, fulfilmentId: String(fulfillment.id) };
      Logger.warn(
        JSON.stringify({ event: 'order_ops.fulfilment_cancel_refused', code, ...ids }),
        FulfilmentCancelGuard.name,
      );
      return code;
    }
    return undefined;
  }

  private async scopeOf(ctx: RequestContext, order: Order): Promise<TenantScope | null> {
    const store = await this.orders.storeOf(ctx, order);
    return store === null ? null : new RequestTenantScope(ctx, toBusinessId(store.scope.businessId));
  }

  private async hasMoved(ctx: RequestContext, { id, state }: Fulfillment): Promise<boolean> {
    return (await fulfilmentStateOf(this.connection, ctx, id)) !== state;
  }

  private async goodsRefusal(
    scope: TenantScope,
    orderId: string,
    { id, state }: Fulfillment,
  ): Promise<string | undefined> {
    const codOrderId = await this.reader.idOfOrder(scope, orderId);
    if (codOrderId === null) return undefined;
    if ((await this.reader.goodsPlaceOf(scope, orderId)) !== 'away') return C.GOODS_ARRIVED;
    if (await this.parcels.hasLive(scope, codOrderId)) return C.PARCEL_LIVE;
    const mayHaveLeft = state === 'Pending' && (await this.parcels.mayHaveLeftWith(scope, codOrderId, String(id)));
    return mayHaveLeft ? C.PARCEL_IN_DOUBT : undefined;
  }
}
