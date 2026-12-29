import type { TenantScope } from '@cod/shared';
import { type NeverSentBy, OUTDATED_DETAIL } from '../domain/constants';
import { isLiveParcel, type ParcelRecord } from '../domain/parcel';
import type { AcceptedParcel, ShippedOrder } from '../domain/ports/dispatch-job.port';
import type { SharedAccounts } from '../domain/ports/order-carrier.port';
import { holdingUnitsOf, unconfirmedOf } from '../domain/unanswered';
import { NO_LONGER_ATTEMPTED, type ParcelSteps } from './parcel-steps';

export interface DoubtPorts {
  readonly steps: ParcelSteps;
  readonly parcels: {
    ofTracking(
      scope: TenantScope,
      carrierAccountId: string,
      trackingNumbers: readonly string[],
    ): Promise<readonly ParcelRecord[]>;
  };
  readonly accounts: SharedAccounts;
}

export interface FoundParcel {
  readonly accepted: AcceptedParcel;
  readonly by: NeverSentBy;
  readonly isOutdated: (orderLockedTx: TenantScope, parcel: ParcelRecord) => Promise<boolean>;
}

export type Adoption =
  | ({ readonly kind: 'adopted'; readonly outdated: boolean } & ShippedOrder)
  | { readonly kind: 'notAdopted'; readonly isNewlyFound: boolean }
  | { readonly kind: 'numberTaken' };

const NOTHING_FOUND = { foundNumber: null, carrierParcelId: null, trackingStatus: null } as const;

/** What becomes of a parcel its carrier never confirmed, and of its units. */
export class DoubtSettlement {
  constructor(private readonly ports: DoubtPorts) {}

  carrierHasIt(scope: TenantScope, parcelId: string, found: FoundParcel): Promise<Adoption | null> {
    return this.withUnconfirmed(scope, parcelId, async (tx, parcel, ofOrder) => {
      const isAnsweredOtherwise = parcel.neverSentAt !== null && parcel.foundNumber === null;
      if (found.by === 'member' && isAnsweredOtherwise) return null;
      if (!(await this.ports.accounts.share(tx, parcel.carrierAccountId))) return null;
      const { trackingNumber } = found.accepted;
      const sameNumber = await this.ports.parcels.ofTracking(tx, parcel.carrierAccountId, [trackingNumber]);
      if (sameNumber.length > 0) return { kind: 'numberTaken' };
      const mayFollow = found.by === 'member' || parcel.neverSentAt === null;
      const fulfilmentId = mayFollow && !ofOrder.some(isLiveParcel) ? await this.unitsAsSent(tx, parcel) : null;
      return fulfilmentId === null
        ? this.noteFound(tx, parcel, found.accepted)
        : this.adopt(tx, { ...parcel, fulfilmentId }, found);
    });
  }

  neverSent(scope: TenantScope, parcelId: string, by: NeverSentBy): Promise<'settled' | 'found' | null> {
    const { ports } = this.ports.steps;
    return this.withUnconfirmed(scope, parcelId, async (tx, parcel) => {
      if (by === 'member' && parcel.neverSentAt !== null) return null;
      if (by === 'member' && parcel.foundNumber !== null) return 'found';
      const answered = parcel.neverSentAt === null ? { neverSentAt: ports.now(), neverSentBy: by } : {};
      await ports.parcels.update(tx, parcel.id, { ...NOTHING_FOUND, ...answered });
      if (parcel.neverSentAt !== null) return null;
      await this.ports.steps.releaseUnlessHeld(tx, parcel);
      return 'settled';
    });
  }

  /** After the order's other parcel gave its units back: those a parcel in doubt may hold leave the shelf again. */
  async keepUnitsOffTheShelf(
    orderLockedTx: TenantScope,
    order: Pick<ParcelRecord, 'codOrderId' | 'storeId'>,
  ): Promise<void> {
    const { parcels } = this.ports.steps.ports;
    for (const parcel of holdingUnitsOf(await parcels.ofOrders(orderLockedTx, [order.codOrderId]))) {
      const fulfilmentId = await this.unitsAsSent(orderLockedTx, parcel);
      if (fulfilmentId !== null) await parcels.update(orderLockedTx, parcel.id, { fulfilmentId });
    }
  }

  private withUnconfirmed<T>(
    scope: TenantScope,
    parcelId: string,
    work: (tx: TenantScope, parcel: ParcelRecord, ofOrder: readonly ParcelRecord[]) => Promise<T | null>,
  ): Promise<T | null> {
    const { steps } = this.ports;
    return steps.withLocked(scope, { parcelId, state: 'failed' }, async (tx, parcel) => {
      const ofOrder = await steps.ports.parcels.ofOrders(tx, [parcel.codOrderId]);
      return unconfirmedOf(ofOrder).some(({ id }) => id === parcel.id) ? work(tx, parcel, ofOrder) : null;
    });
  }

  private async unitsAsSent(tx: TenantScope, parcel: ParcelRecord): Promise<string | null> {
    const { codOrderId, storeId, fulfilmentId } = parcel;
    if (fulfilmentId === null) return null;
    const opening = await this.ports.steps.ports.fulfilments.openAsSent(tx, { codOrderId, storeId, fulfilmentId });
    return opening.kind === 'opened' ? opening.fulfilmentId : null;
  }

  private async noteFound(tx: TenantScope, parcel: ParcelRecord, accepted: AcceptedParcel): Promise<Adoption> {
    const { trackingNumber: foundNumber, carrierParcelId, trackingStatus } = accepted;
    await this.ports.steps.ports.parcels.update(tx, parcel.id, { foundNumber, carrierParcelId, trackingStatus });
    return { kind: 'notAdopted', isNewlyFound: parcel.foundNumber === null };
  }

  private async adopt(
    tx: TenantScope,
    parcel: ParcelRecord & { readonly fulfilmentId: string },
    { accepted, isOutdated }: FoundParcel,
  ): Promise<Adoption> {
    const outdated = await isOutdated(tx, parcel);
    const settled = {
      ...NO_LONGER_ATTEMPTED,
      ...{ reason: null, reasonDetail: outdated ? OUTDATED_DETAIL : null, callStartedAt: null },
      ...{ foundNumber: null, neverSentAt: null, neverSentBy: null },
    };
    const { trackingNumber, carrierParcelId, trackingStatus } = accepted;
    const taken = { ...settled, trackingNumber, carrierParcelId, trackingStatus };
    await this.ports.steps.ports.parcels.update(tx, parcel.id, taken);
    const shipped = await this.ports.steps.sendOff(tx, { ...parcel, ...taken });
    return { kind: 'adopted', outdated, ...shipped };
  }
}
