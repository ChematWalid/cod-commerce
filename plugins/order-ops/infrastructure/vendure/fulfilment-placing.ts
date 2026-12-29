import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { FulfillmentTransitionData } from '@vendure/core';
import type { FulfilmentOrigin } from '../../domain/ports/fulfilment-places.port';
import { RegisteredFulfilmentPlaces } from '../fulfilment-places.registry';
import { STATES_ENTERED_WITH_A_STOCK_MOVE } from './fulfilment-stock-queue';
import { OrderMoveRecorder } from './order-move-recorder';
import { currentOrderOpsAction } from './order-ops-action.context';

const UNNAMED_ORIGIN: FulfilmentOrigin = { originId: null, isAtCarrier: false };

@Injectable()
export class FulfilmentPlacing {
  constructor(
    private readonly orders: OrderMoveRecorder,
    private readonly places: RegisteredFulfilmentPlaces,
  ) {}

  async placeFor(toState: string, { ctx, fulfillment, orders }: FulfillmentTransitionData): Promise<void> {
    if (!STATES_ENTERED_WITH_A_STOCK_MOVE.has(toState)) return;
    for (const order of orders) {
      const store = await this.orders.storeOf(ctx, order);
      if (store === null) continue;
      const { businessId, storeId } = store.scope;
      const scope = new RequestTenantScope(ctx, toBusinessId(businessId));
      const origin = currentOrderOpsAction(String(order.id)).origin ?? UNNAMED_ORIGIN;
      await this.places.take({ scope, storeId }, String(fulfillment.id), origin);
    }
  }
}
