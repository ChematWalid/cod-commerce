import {
  inOrderLockOrder,
  TERMINAL_TRACKING_STATUSES,
  type TenantScope,
  TRACKING_ACTION_CODES as A,
  TRACKING_ERROR_CODES as C,
} from '@cod/shared';
import type {
  ActionAnswer,
  ActionEnd,
  ActionParcel,
  ActionParcels,
  ActionRule,
  UndispatchedOrders,
} from '../domain/ports/parcel-actions.port';
import type { UndispatchSignals } from '../domain/ports/signals.port';
import type { ParcelEligibility } from './parcel-eligibility';

/** What {@link UndispatchService} works with. */
export interface UndispatchPorts {
  readonly eligibility: ParcelEligibility;
  readonly parcels: Pick<ActionParcels, 'find' | 'lock' | 'update'>;
  readonly orders: UndispatchedOrders;
  readonly signals: UndispatchSignals;
  readonly now: () => Date;
}

/** Taking a parcel back from its carrier before it leaves (D5206). */
export class UndispatchService implements ActionRule<boolean> {
  constructor(private readonly ports: UndispatchPorts) {}

  async check(scope: TenantScope, parcelId: string): Promise<ActionEnd | null> {
    const refused = await this.ports.eligibility.check(scope, 'undispatch', parcelId);
    if (refused !== null) return refused;
    const parcel = await this.ports.parcels.find(scope, parcelId);
    const isEnded = parcel !== null && (await this.ports.orders.ended(scope, parcel));
    return isEnded ? { status: 'failed', code: C.PARCEL_FINISHED } : null;
  }

  /** Whatever stage the parcel reached meanwhile, an accepted cancel stands, unless it was delivered or returned (D5215). */
  settle(scope: TenantScope, answer: ActionAnswer<boolean>): Promise<ActionEnd> {
    const ref = { businessId: scope.businessId, parcelId: answer.parcelId };
    return this.ports.signals.undispatching(ref, () => this.settled(scope, answer));
  }

  private async settled(scope: TenantScope, answer: ActionAnswer<boolean>): Promise<ActionEnd> {
    if (!answer.outcome) return { status: 'refused', code: A.CARRIER_REFUSED_CANCEL };
    const parcel = await this.locked(scope, answer.parcelId);
    if (parcel?.state !== 'dispatched') return { status: 'failed', code: C.NOT_FOUND };
    const { trackingStatus } = parcel;
    if (trackingStatus !== null && TERMINAL_TRACKING_STATUSES.includes(trackingStatus)) {
      return { status: 'failed', code: C.PARCEL_FINISHED };
    }
    const at = this.ports.now();
    await this.ports.parcels.update(scope, parcel.id, { state: 'undispatched', stateAt: at, undispatchedAt: at });
    await this.ports.orders.undispatch(scope, parcel, answer.requestedById);
    return { status: 'done' };
  }

  private async locked(scope: TenantScope, parcelId: string): Promise<ActionParcel | null> {
    const found = await this.ports.parcels.find(scope, parcelId);
    if (found === null) return null;
    let parcel: ActionParcel | null = null;
    await inOrderLockOrder({
      orderRows: () => this.ports.orders.lock(scope, found),
      parcelRows: async () => {
        parcel = await this.ports.parcels.lock(scope, parcelId);
      },
    });
    return parcel;
  }
}
