import type { TenantScope } from '@cod/shared';
import { type NeverSentBy, OUTDATED_DETAIL } from '../domain/constants';
import { isLiveParcel, type ParcelPatch, type ParcelRecord } from '../domain/parcel';
import type { AcceptedParcel, ShippedOrder } from '../domain/ports/dispatch-job.port';
import type { FollowJournal, GoodsSaid, UnitsAsSent } from '../domain/ports/doubt.port';
import type { UnitsBackOutcome } from '../domain/ports/dispatch-origins.port';
import type { MadeOrder } from '../domain/ports/found-parcel-orders.port';
import type { SharedAccounts } from '../domain/ports/order-carrier.port';
import { holdingUnitsOf, unconfirmedOf } from '../domain/unanswered';
import { aheadOf, noOrderCanEverFollow, orderMayFollow } from './may-follow';
import type { OwnOrder } from './own-order';
import { type LockedParcel, NO_LONGER_ATTEMPTED, type ParcelSteps } from './parcel-steps';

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
  readonly units: UnitsAsSent;
  readonly journal: FollowJournal;
  readonly ownOrder: Pick<OwnOrder, 'lockExchanged' | 'planFor' | 'sentWith' | 'make'>;
}

export interface FoundParcel {
  readonly accepted: AcceptedParcel;
  readonly by: NeverSentBy;
  readonly isNoteOnly?: boolean;
  readonly isOutdated: (orderLockedTx: TenantScope, parcel: ParcelRecord) => Promise<boolean>;
}

export type Adoption =
  | ({
      readonly kind: 'adopted';
      readonly outdated: boolean;
      readonly countedOutVariantIds: readonly string[];
    } & ShippedOrder)
  | ({ readonly kind: 'ownOrder' } & Pick<MadeOrder, 'codOrderId' | 'orderNumber' | 'shortVariantIds'>)
  | { readonly kind: 'notAdopted'; readonly isNewlyFound: boolean; readonly isNoteOnly: boolean }
  | { readonly kind: 'numberTaken' };

const NOTHING_FOUND = { foundNumber: null, carrierParcelId: null, trackingStatus: null } as const;

export class DoubtSettlement {
  private readonly lockExchanged: NonNullable<LockedParcel['lockBefore']> = (tx, parcel) =>
    this.ports.ownOrder.lockExchanged(tx, parcel);

  constructor(private readonly ports: DoubtPorts) {}

  carrierHasIt(scope: TenantScope, parcelId: string, found: FoundParcel): Promise<Adoption | null> {
    return this.withUnconfirmed(scope, { parcelId, lockBefore: this.lockExchanged }, async (tx, parcel, ofOrder) => {
      const isAnsweredOtherwise = parcel.neverSentAt !== null && parcel.foundNumber === null;
      if (found.by === 'member' && isAnsweredOtherwise) return null;
      if (!(await this.ports.accounts.share(tx, parcel.carrierAccountId))) return null;
      const { trackingNumber } = found.accepted;
      const sameNumber = await this.ports.parcels.ofTracking(tx, parcel.carrierAccountId, [trackingNumber]);
      if (sameNumber.length > 0) return { kind: 'numberTaken' };
      const mayFollow = found.by === 'member' || parcel.neverSentAt === null;
      const followed = mayFollow && !ofOrder.some(isLiveParcel) ? await this.follow(tx, parcel, found) : null;
      if (followed !== null) return followed;
      return this.leftBehind(tx, parcel, found, ofOrder);
    });
  }

  private async follow(tx: TenantScope, parcel: ParcelRecord, found: FoundParcel): Promise<Adoption | null> {
    const { codOrderId, storeId, fulfilmentId } = parcel;
    if (fulfilmentId === null) return null;
    const held = await this.unitsAsSent(tx, parcel);
    const isByHand = held === null && (await this.ports.units.leftByHand(tx, { codOrderId, storeId, fulfilmentId }));
    if (held === null && !isByHand) return null;
    const followed = { ...parcel, fulfilmentId: held ?? fulfilmentId };
    const countedOutVariantIds = await this.ports.steps.keepCounted(tx, parcel, followed);
    const adopted = await this.adopt(tx, followed, found);
    if (isByHand) await this.ports.journal.followedAfterHand(tx, parcel);
    return { kind: 'adopted', countedOutVariantIds, ...adopted };
  }

  private async leftBehind(
    tx: TenantScope,
    parcel: ParcelRecord,
    found: FoundParcel,
    ofOrder: readonly ParcelRecord[],
  ): Promise<Adoption> {
    const isOnlyNoted = found.isNoteOnly === true || (await this.waitsForAnswer(tx, parcel, found.by, ofOrder));
    return isOnlyNoted ? this.noteFound(tx, parcel, found) : this.giveOwnOrder(tx, parcel, found, ofOrder);
  }

  neverSent(scope: TenantScope, parcelId: string, by: NeverSentBy): Promise<'settled' | 'found' | null> {
    const { ports } = this.ports.steps;
    return this.withUnconfirmed(scope, { parcelId }, async (tx, parcel) => {
      if (by === 'member' && parcel.neverSentAt !== null) return null;
      if (by === 'member' && parcel.foundNumber !== null) return 'found';
      const answered = parcel.neverSentAt === null ? await this.firstAnswer(tx, parcel, by) : {};
      await ports.parcels.update(tx, parcel.id, { ...NOTHING_FOUND, ...answered });
      if (parcel.neverSentAt !== null) return null;
      await this.ports.steps.releaseUnlessHeld(tx, parcel);
      return 'settled';
    });
  }

  handledByHand(scope: TenantScope, parcelId: string, said: GoodsSaid): Promise<UnitsBackOutcome | 'notByHand' | null> {
    const { steps } = this.ports;
    return this.withUnconfirmed(
      scope,
      { parcelId, lockBefore: this.lockExchanged },
      async (tx, parcel, ofOrder): Promise<UnitsBackOutcome | 'notByHand'> => {
        if (parcel.foundNumber === null) return 'notByHand';
        if (!noOrderCanEverFollow(await aheadOf(this.ports, tx, parcel, ofOrder))) return 'notByHand';
        const outcome = await steps.handledByHand(tx, parcel, said);
        if (outcome.kind === 'countedSince') return outcome;
        await steps.ports.parcels.update(tx, parcel.id, { handledAt: steps.ports.now(), sentOrder: null });
        return outcome;
      },
    );
  }

  private async firstAnswer(tx: TenantScope, parcel: ParcelRecord, by: NeverSentBy): Promise<ParcelPatch> {
    const sentOrder = await this.ports.ownOrder.sentWith(tx, parcel);
    return { neverSentAt: this.ports.steps.ports.now(), neverSentBy: by, sentOrder };
  }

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
    locked: Omit<LockedParcel, 'state'>,
    work: (tx: TenantScope, parcel: ParcelRecord, ofOrder: readonly ParcelRecord[]) => Promise<T | null>,
  ): Promise<T | null> {
    const { steps } = this.ports;
    return steps.withLocked(scope, { ...locked, state: 'failed' }, async (tx, parcel) => {
      const ofOrder = await steps.ports.parcels.ofOrders(tx, [parcel.codOrderId]);
      return unconfirmedOf(ofOrder).some(({ id }) => id === parcel.id) ? work(tx, parcel, ofOrder) : null;
    });
  }

  private async unitsAsSent(tx: TenantScope, parcel: ParcelRecord): Promise<string | null> {
    const { fulfilmentId } = parcel;
    if (fulfilmentId === null) return null;
    const opening = await this.ports.steps.openAsSentAtOrigin(tx, { ...parcel, fulfilmentId });
    return opening.kind === 'opened' ? opening.fulfilmentId : null;
  }

  private async waitsForAnswer(
    tx: TenantScope,
    parcel: ParcelRecord,
    by: NeverSentBy,
    ofOrder: readonly ParcelRecord[],
  ): Promise<boolean> {
    if (by === 'member' || parcel.neverSentAt === null) return false;
    return parcel.neverSentBy === 'member' || orderMayFollow(this.ports.units, tx, parcel, ofOrder);
  }

  private async giveOwnOrder(
    tx: TenantScope,
    parcel: ParcelRecord,
    found: FoundParcel,
    ofOrder: readonly ParcelRecord[],
  ): Promise<Adoption> {
    const plan = await this.ports.ownOrder.planFor(tx, parcel, ofOrder);
    if (plan.kind !== 'possible') return this.noteFound(tx, parcel, found);
    const { accepted } = found;
    const made = await this.ports.ownOrder.make(tx, { parcel, accepted, sent: plan.sent });
    const { codOrderId, orderNumber, shortVariantIds } = made;
    return { kind: 'ownOrder', codOrderId, orderNumber, shortVariantIds };
  }

  private async noteFound(
    tx: TenantScope,
    parcel: ParcelRecord,
    { accepted, by, isNoteOnly = false }: FoundParcel,
  ): Promise<Adoption> {
    const { trackingNumber: foundNumber, carrierParcelId, trackingStatus } = accepted;
    const sentOrder = await this.ports.ownOrder.sentWith(tx, parcel);
    const isMadeByTheNextCheck = by === 'member' && isNoteOnly;
    const noted = {
      ...{ foundNumber, carrierParcelId, trackingStatus, sentOrder },
      ...(isMadeByTheNextCheck ? { neverSentAt: null, neverSentBy: null } : {}),
    };
    await this.ports.steps.ports.parcels.update(tx, parcel.id, noted);
    return { kind: 'notAdopted', isNewlyFound: parcel.foundNumber === null, isNoteOnly };
  }

  private async adopt(
    tx: TenantScope,
    parcel: ParcelRecord & { readonly fulfilmentId: string },
    { accepted, isOutdated }: FoundParcel,
  ): Promise<ShippedOrder & { readonly outdated: boolean }> {
    const outdated = await isOutdated(tx, parcel);
    const settled = {
      ...NO_LONGER_ATTEMPTED,
      ...{ reason: null, reasonDetail: outdated ? OUTDATED_DETAIL : null, callStartedAt: null },
      ...{ foundNumber: null, neverSentAt: null, neverSentBy: null, sentOrder: null },
    };
    const { trackingNumber, carrierParcelId, trackingStatus } = accepted;
    const taken = { ...settled, trackingNumber, carrierParcelId, trackingStatus };
    await this.ports.steps.ports.parcels.update(tx, parcel.id, taken);
    const shipped = await this.ports.steps.sendOff(tx, { ...parcel, ...taken });
    return { outdated, ...shipped };
  }
}
