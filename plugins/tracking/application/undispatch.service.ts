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
import type { ParcelEligibility } from './parcel-eligibility';

/** Taking a parcel back from its carrier before it leaves (D5206). */
export class UndispatchService implements ActionRule<boolean> {
  constructor(
    private readonly eligibility: ParcelEligibility,
    private readonly parcels: Pick<ActionParcels, 'find' | 'lock' | 'update'>,
    private readonly orders: UndispatchedOrders,
    private readonly now: () => Date,
  ) {}

  async check(scope: TenantScope, parcelId: string): Promise<ActionEnd | null> {
    const refused = await this.eligibility.check(scope, 'undispatch', parcelId);
    if (refused !== null) return refused;
    const parcel = await this.parcels.find(scope, parcelId);
    const isEnded = parcel !== null && (await this.orders.ended(scope, parcel));
    return isEnded ? { status: 'failed', code: C.PARCEL_FINISHED } : null;
  }

  /** Whatever stage the parcel reached meanwhile, an accepted cancel stands, unless it was delivered or returned (D5215). */
  async settle(scope: TenantScope, answer: ActionAnswer<boolean>): Promise<ActionEnd> {
    if (!answer.outcome) return { status: 'refused', code: A.CARRIER_REFUSED_CANCEL };
    const parcel = await this.locked(scope, answer.parcelId);
    if (parcel?.state !== 'dispatched') return { status: 'failed', code: C.NOT_FOUND };
    const { trackingStatus } = parcel;
    if (trackingStatus !== null && TERMINAL_TRACKING_STATUSES.includes(trackingStatus)) {
      return { status: 'failed', code: C.PARCEL_FINISHED };
    }
    const at = this.now();
    await this.parcels.update(scope, parcel.id, { state: 'undispatched', stateAt: at, undispatchedAt: at });
    await this.orders.undispatch(scope, parcel, answer.requestedById);
    return { status: 'done' };
  }

  private async locked(scope: TenantScope, parcelId: string): Promise<ActionParcel | null> {
    const found = await this.parcels.find(scope, parcelId);
    if (found === null) return null;
    let parcel: ActionParcel | null = null;
    await inOrderLockOrder({
      orderRows: () => this.orders.lock(scope, found),
      parcelRows: async () => {
        parcel = await this.parcels.lock(scope, parcelId);
      },
    });
    return parcel;
  }
}
