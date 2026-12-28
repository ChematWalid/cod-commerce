import { inOrderLockOrder, isParcelEnd, type TenantScope } from '@cod/shared';
import { UnknownParcelEndError } from '../domain/errors';
import type { TrackedOrders, TrackedParcel, TrackedParcels } from '../domain/ports/apply-parcel-event.port';

export interface ParcelEndIdsPorts {
  readonly parcels: Pick<TrackedParcels, 'lock'> & {
    ofOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly TrackedParcel[]>;
  };
  readonly orders: Pick<TrackedOrders, 'lock'>;
  readonly ends: { presentOf(tx: TenantScope, lockedParcel: TrackedParcel): Promise<{ readonly id: string } | null> };
}

/** The id of the end an order's parcel has now, null without one; call it in your transaction before you lock `cod_order`. */
export class ParcelEndIds {
  constructor(private readonly ports: ParcelEndIdsPorts) {}

  async endIdOf(tx: TenantScope, codOrderId: string): Promise<string | null> {
    const parcels = await this.ports.parcels.ofOrders(tx, [codOrderId]);
    const atCarrier = parcels.find(({ state }) => state === 'dispatched');
    if (atCarrier === undefined) return null;
    let endId: string | null = null;
    await inOrderLockOrder({
      orderRows: () => this.ports.orders.lock(tx, atCarrier),
      parcelRows: async () => {
        endId = await this.lockedEndIdOf(tx, atCarrier.id);
      },
    });
    return endId;
  }

  private async lockedEndIdOf(tx: TenantScope, parcelId: string): Promise<string | null> {
    const parcel = await this.ports.parcels.lock(tx, parcelId);
    if (parcel?.state !== 'dispatched') return null;
    if (parcel.trackingStatus === null || !isParcelEnd(parcel.trackingStatus)) return null;
    const end = await this.ports.ends.presentOf(tx, parcel);
    if (end === null) throw new UnknownParcelEndError(parcelId);
    return end.id;
  }
}
