import { CodOrderDispatchReader, CodOrderLocks, CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { ORDER_DISPATCH, type OrderDispatchPort } from '@cod/plugin-order-ops';
import { type CodOrderState, compareLockIds, type ParcelEnd, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type {
  EndedBy,
  ReopenedOrders,
  TrackedOrderCopy,
  TrackedOrders,
  TrackedParcel,
} from '../domain/ports/apply-parcel-event.port';
import type { DeliveredOrders } from '../domain/ports/delivered-orders.port';
import type { UndispatchedOrders } from '../domain/ports/parcel-actions.port';
import { trackingSignals } from './tracking.signals';

/** {@link TrackedOrders}: order-ops moves the order, order-intake writes its read model. */
@Injectable()
export class TrackedOrdersAdapter implements TrackedOrders, ReopenedOrders, UndispatchedOrders, DeliveredOrders {
  constructor(
    @Inject(ORDER_DISPATCH) private readonly orders: OrderDispatchPort,
    private readonly rows: CodOrderTrackingWriter,
    private readonly reader: CodOrderDispatchReader,
    private readonly rowLocks: CodOrderLocks,
  ) {}

  async statusOf(scope: TenantScope, { codOrderId, storeId }: TrackedParcel): Promise<CodOrderState | null> {
    const [order] = await this.reader.findForDispatch(scope, [storeId], [codOrderId]);
    return order?.status ?? null;
  }

  async ended(scope: TenantScope, parcel: TrackedParcel): Promise<boolean> {
    const status = await this.statusOf(scope, parcel);
    return status === 'Delivered' || status === 'Returned';
  }

  lock(scope: TenantScope, parcel: TrackedParcel): Promise<void> {
    return this.orders.lock(scope, parcel);
  }

  async lockWithOriginals(scope: TenantScope, parcels: readonly TrackedParcel[]): Promise<void> {
    const originals = await this.reader.originalsOf(
      scope,
      parcels.map(({ codOrderId }) => codOrderId),
    );
    const orders = [...originals, ...parcels].sort((left, right) => compareLockIds(left.orderId, right.orderId));
    for (const order of orders) await this.orders.lock(scope, order);
    await this.rowLocks.byIdAscending(
      scope,
      orders.map(({ codOrderId }) => codOrderId),
    );
  }

  copy(scope: TenantScope, codOrderId: string, copy: TrackedOrderCopy): Promise<void> {
    return this.rows.apply(scope, codOrderId, copy);
  }

  takeBackEnd(...[scope, codOrderId, before]: Parameters<ReopenedOrders['takeBackEnd']>): Promise<void> {
    return this.rows.takeBackEnd(scope, codOrderId, before);
  }

  async reopen(
    scope: TenantScope,
    { codOrderId, storeId, fulfilmentId }: TrackedParcel,
    { source, actorId }: EndedBy,
  ): Promise<void> {
    if (fulfilmentId === null) return;
    const move = { codOrderId, storeId, fulfilmentId, actor: { actorKind: source, actorId } };
    if ((await this.orders.reopenEnded(scope, move)) === 'left') {
      trackingSignals.orderNotReopened({ businessId: scope.businessId, codOrderId });
    }
  }

  async undispatch(scope: TenantScope, parcel: TrackedParcel, requestedById: string | null): Promise<void> {
    const { codOrderId, storeId, fulfilmentId } = parcel;
    if (fulfilmentId !== null) {
      // eslint-disable-next-line cod-ids/no-numeric-id -- Vendure core id: an int4 column value, exact as a number
      const actorId = requestedById === null ? null : Number(requestedById);
      const actor = { actorKind: 'staff', actorId } as const;
      await this.orders.undispatch(scope, { codOrderId, storeId, fulfilmentId, actor });
    }
    await this.rows.clear(scope, codOrderId);
  }

  async close(
    scope: TenantScope,
    { codOrderId, storeId, fulfilmentId }: TrackedParcel,
    actorId: number | null,
  ): Promise<boolean> {
    if (fulfilmentId === null) return false;
    const actor = { actorKind: 'staff', actorId } as const;
    return (await this.orders.closeDelivered(scope, { codOrderId, storeId, fulfilmentId, actor })) === 'moved';
  }

  async finish(
    scope: TenantScope,
    { codOrderId, storeId, fulfilmentId }: TrackedParcel,
    to: ParcelEnd,
    { source, actorId }: EndedBy,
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
