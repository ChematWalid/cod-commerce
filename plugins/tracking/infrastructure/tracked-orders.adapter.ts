import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { ORDER_DISPATCH, type OrderDispatchPort } from '@cod/plugin-order-ops';
import type { ParcelEventSource, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { TrackedOrderCopy, TrackedOrders, TrackedParcel } from '../domain/ports/apply-parcel-event.port';

/** {@link TrackedOrders}: order-ops moves the order, order-intake writes its read model. */
@Injectable()
export class TrackedOrdersAdapter implements TrackedOrders {
  constructor(
    @Inject(ORDER_DISPATCH) private readonly orders: OrderDispatchPort,
    private readonly rows: CodOrderTrackingWriter,
  ) {}

  lock(scope: TenantScope, parcel: TrackedParcel): Promise<void> {
    return this.orders.lock(scope, parcel);
  }

  copy(scope: TenantScope, codOrderId: string, copy: TrackedOrderCopy): Promise<void> {
    return this.rows.apply(scope, codOrderId, copy);
  }

  async finish(
    scope: TenantScope,
    { codOrderId, storeId, fulfilmentId }: TrackedParcel,
    to: 'delivered' | 'returned',
    { source, actorId }: { source: ParcelEventSource; actorId: number | null },
  ): Promise<void> {
    if (fulfilmentId === null) return;
    const move = { codOrderId, storeId, fulfilmentId, actor: { actorKind: source, actorId } };
    const moved = await (to === 'delivered' ? this.orders.deliver(scope, move) : this.orders.takeBack(scope, move));
    // The parcel is final but the order did not follow (hand moves in Vendure): someone has to look.
    if (moved === 'left') {
      Logger.warn(JSON.stringify({ event: 'tracking.order-not-moved', codOrderId, to }), 'Tracking');
    }
  }
}
