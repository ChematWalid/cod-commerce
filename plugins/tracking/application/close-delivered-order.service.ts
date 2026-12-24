import { inOrderLockOrder, type TenantScope, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { ScopedTransactions } from '../domain/ports/apply-parcel-event.port';
import type { ActionParcel, ActionParcels, TrackingActionSignals } from '../domain/ports/parcel-actions.port';
import type { DeliveredOrders } from '../domain/ports/delivered-orders.port';

/** What {@link CloseDeliveredOrderService} works with. */
export interface CloseDeliveredOrderPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: Pick<ActionParcels, 'ofOrders' | 'lock'>;
  readonly orders: DeliveredOrders;
  readonly signals: Pick<TrackingActionSignals, 'settledInline'>;
}

type Refusal = typeof C.NOT_FOUND | typeof C.PARCEL_FINISHED | typeof C.ORDER_NOT_CLOSABLE;

/**
 * Brings an order to Delivered, and its cash to settled, when its parcel was delivered but it stayed Confirmed: someone
 * had marked its fulfilment delivered by hand before it shipped (#636). The parcel, already final, does not change.
 */
export class CloseDeliveredOrderService {
  constructor(private readonly ports: CloseDeliveredOrderPorts) {}

  /**
   * One transaction, so asking twice at once settles once.
   *
   * @throws {TrackingRefusalError} not found, already finished, or its fulfilments do not hold every unit delivered.
   */
  async close(scope: TenantScope, codOrderId: string, actorId: number | null): Promise<void> {
    const refusal = await this.ports.transactions.run(scope, (tx) => this.closed(tx, codOrderId, actorId));
    const end = refusal === null ? { status: 'done' as const } : { status: 'refused' as const, code: refusal };
    this.ports.signals.settledInline({ kind: 'close-order', codOrderId, ...end });
    if (refusal !== null) throw new TrackingRefusalError(refusal);
  }

  private async closed(tx: TenantScope, codOrderId: string, actorId: number | null): Promise<Refusal | null> {
    const parcel = await this.locked(tx, codOrderId);
    if (parcel === null) return C.NOT_FOUND;
    if (await this.ports.orders.ended(tx, parcel)) return C.PARCEL_FINISHED;
    const delivered = parcel.trackingStatus === 'delivered';
    return delivered && (await this.ports.orders.close(tx, parcel, actorId)) ? null : C.ORDER_NOT_CLOSABLE;
  }

  private async locked(tx: TenantScope, codOrderId: string): Promise<ActionParcel | null> {
    const found = (await this.ports.parcels.ofOrders(tx, [codOrderId])).find(({ state }) => state === 'dispatched');
    if (found === undefined) return null;
    let parcel: ActionParcel | null = null;
    await inOrderLockOrder({
      orderRows: () => this.ports.orders.lock(tx, found),
      parcelRows: async () => {
        parcel = await this.ports.parcels.lock(tx, found.id);
      },
    });
    return parcel;
  }
}
