import { CodOrderReader } from '@cod/plugin-order-intake';
import { OutboxService } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { DOMAIN_EVENT_NAMES, orderFulfilmentChangedPayloadSchema, toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { FulfillmentTransitionData } from '@vendure/core';
import { CodOrderRowMissingError } from '../../domain/errors';
import { goodsMoveOf } from '../../domain/goods-move';
import { OrderMoveRecorder } from './order-move-recorder';

@Injectable()
export class GoodsMoveRecorder {
  constructor(
    private readonly orders: OrderMoveRecorder,
    private readonly reader: CodOrderReader,
    @Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>,
  ) {}

  async record(fromState: string, toState: string, moved: FulfillmentTransitionData): Promise<void> {
    const to = goodsMoveOf(fromState, toState);
    if (to === null) return;
    const at = new Date().toISOString();
    for (const order of moved.orders) {
      const store = await this.orders.storeOf(moved.ctx, order);
      if (store === null) continue;
      const { businessId, storeId } = store.scope;
      const scope = new RequestTenantScope(moved.ctx, toBusinessId(businessId));
      const orderId = String(order.id);
      const codOrderId = await this.reader.idOfOrder(scope, orderId);
      if (codOrderId === null) throw new CodOrderRowMissingError(orderId);
      const fulfilmentId = String(moved.fulfillment.id);
      await this.outbox.add(scope, {
        topic: DOMAIN_EVENT_NAMES.OrderFulfilmentChanged,
        aggregateId: codOrderId,
        storeId,
        payload: orderFulfilmentChangedPayloadSchema.parse({ orderId, codOrderId, storeId, fulfilmentId, to, at }),
      });
    }
  }
}
