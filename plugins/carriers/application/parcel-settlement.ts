import { type DispatchReason, inOrderLockOrder, type ParcelState, type TenantScope } from '@cod/shared';
import { DISPATCH_GIVE_UP_MS, DISPATCH_LEASE_MS, NOT_SHIPPED_DETAIL, OUTDATED_DETAIL } from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import type {
  AcceptedParcel,
  DispatchAnnouncer,
  OrderFulfilments,
  OrderParcels,
  ParcelStore,
  ShippedOrder,
} from '../domain/ports/dispatch-job.port';
import type { DispatchOrigins } from '../domain/ports/dispatch-origins.port';
import type { SharedAccounts } from '../domain/ports/order-carrier.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';
import { mayBeTakenOver } from '../domain/unanswered';

export interface ParcelClaim {
  readonly parcel: ParcelRecord;
  readonly lease: Date;
}

type HeldElsewhereOrOver = null;

export type Claiming =
  | { readonly kind: 'claimed'; readonly claim: ParcelClaim }
  | ({ readonly kind: 'refused' } & FailedParcel)
  | HeldElsewhereOrOver;

export interface VersionRule {
  readonly isOutdated: (orderLockedTx: TenantScope, parcel: ParcelRecord) => Promise<boolean>;
  readonly takesOutdated: boolean;
}

export type TakenOver = ShippedOrder & { readonly outdated: boolean };

export interface FailedParcel {
  readonly parcel: ParcelRecord;
  readonly reason: DispatchReason;
}

export interface ParcelFailure {
  readonly reason: DispatchReason;
  readonly detail: string | null;
  readonly callStartedAt: Date | null;
}

export interface SettlementPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: ParcelStore &
    Pick<OrderParcels, 'ofOrders'> & {
      ofTracking(
        scope: TenantScope,
        carrierAccountId: string,
        trackingNumbers: readonly string[],
      ): Promise<readonly ParcelRecord[]>;
    };
  readonly accounts: SharedAccounts;
  readonly fulfilments: OrderFulfilments;
  readonly origins: Pick<DispatchOrigins, 'originOf'>;
  readonly announcer: DispatchAnnouncer;
  readonly now: () => Date;
}

const carrierMayHaveIt = ({ callStartedAt }: Pick<ParcelFailure, 'callStartedAt'>): boolean => callStartedAt !== null;

const reasonForMerchant = (failure: Pick<ParcelFailure, 'reason' | 'callStartedAt'>): DispatchReason =>
  carrierMayHaveIt(failure) ? 'carrierNoAnswer' : failure.reason;

const NO_LONGER_ATTEMPTED = { claimedUntil: null, nextAttemptAt: null } as const;

export class ParcelSettlement {
  constructor(private readonly ports: SettlementPorts) {}

  async claim(scope: TenantScope, parcelId: string): Promise<Claiming> {
    return this.withLockedParcel(scope, parcelId, async (tx, parcel) => {
      const now = this.ports.now();
      if (parcel.claimedUntil !== null && parcel.claimedUntil > now) return null;
      const opening = await this.openAtOrigin(tx, parcel);
      const isAcceptedByCarrier = parcel.trackingNumber !== null;
      if (opening.kind === 'refused' && !isAcceptedByCarrier) {
        const { codOrderId, storeId, fulfilmentId, callStartedAt } = parcel;
        const reason = reasonForMerchant({ reason: opening.reason, callStartedAt });
        await this.ports.parcels.update(tx, parcelId, {
          ...NO_LONGER_ATTEMPTED,
          state: 'failed',
          stateAt: now,
          reason,
        });
        if (fulfilmentId !== null) await this.ports.fulfilments.release(tx, { codOrderId, storeId, fulfilmentId });
        return { kind: 'refused', parcel, reason };
      }
      const lease = new Date(now.getTime() + DISPATCH_LEASE_MS);
      const fulfilmentId = opening.kind === 'opened' ? opening.fulfilmentId : parcel.fulfilmentId;
      const taken = { fulfilmentId, claimedUntil: lease, nextAttemptAt: lease };
      await this.ports.parcels.update(tx, parcelId, taken);
      return { kind: 'claimed', claim: { parcel: { ...parcel, ...taken }, lease } };
    });
  }

  async ship(scope: TenantScope, parcelId: string): Promise<ShippedOrder | null> {
    return this.withLockedParcel(scope, parcelId, async (tx, parcel) => {
      if (parcel.trackingNumber === null) return null;
      const fulfilmentId = await this.openedOrPreviousFulfilmentOf(tx, parcel);
      if (fulfilmentId === null) return null;
      return this.sendOff(tx, { ...parcel, trackingNumber: parcel.trackingNumber, fulfilmentId });
    });
  }

  async takeOver(
    scope: TenantScope,
    parcelId: string,
    found: AcceptedParcel,
    version: VersionRule,
  ): Promise<TakenOver | 'leftOutdated' | null> {
    const takeOne = async (tx: TenantScope, parcel: ParcelRecord): Promise<TakenOver | 'leftOutdated' | null> => {
      const { parcels } = this.ports;
      if (!mayBeTakenOver(parcel, await parcels.ofOrders(tx, [parcel.codOrderId]))) return null;
      const isAccountLive = await this.ports.accounts.share(tx, parcel.carrierAccountId);
      if (!isAccountLive) return null;
      const { trackingNumber } = found;
      const liveWithSameNumber = await parcels.ofTracking(tx, parcel.carrierAccountId, [trackingNumber]);
      if (liveWithSameNumber.length > 0) return null;
      const outdated = await version.isOutdated(tx, parcel);
      if (outdated && !version.takesOutdated) return 'leftOutdated';
      const patch = { ...found, reason: null, reasonDetail: outdated ? OUTDATED_DETAIL : null, callStartedAt: null };
      await parcels.update(tx, parcel.id, patch);
      const taken = { ...parcel, ...patch };
      const shipped = await this.sendOff(tx, {
        ...taken,
        fulfilmentId: await this.openedOrPreviousFulfilmentOf(tx, taken),
      });
      const orderStayedBehind = shipped.heldIn !== null;
      if (orderStayedBehind && !outdated) {
        await parcels.update(tx, parcel.id, { reasonDetail: NOT_SHIPPED_DETAIL });
      }
      return { ...shipped, outdated };
    };
    return this.withLockedParcel(scope, parcelId, takeOne, 'failed');
  }

  private async openAtOrigin(tx: TenantScope, parcel: ParcelRecord): ReturnType<OrderFulfilments['open']> {
    const originId = await this.ports.origins.originOf(tx, parcel.id);
    return this.ports.fulfilments.open(tx, { ...parcel, originId });
  }

  private async openedOrPreviousFulfilmentOf(tx: TenantScope, parcel: ParcelRecord): Promise<string | null> {
    const opening = await this.openAtOrigin(tx, parcel);
    return opening.kind === 'opened' ? opening.fulfilmentId : parcel.fulfilmentId;
  }

  private async sendOff(tx: TenantScope, parcel: ParcelRecord & { trackingNumber: string }): Promise<ShippedOrder> {
    const { id, codOrderId, storeId, orderId, carrierAccountId, trackingNumber, fulfilmentId } = parcel;
    const dispatchedAt = this.ports.now();
    const trackingStatus = parcel.trackingStatus ?? 'to-desk';
    const sent = { state: 'dispatched', stateAt: dispatchedAt, dispatchedAt, trackingStatus, fulfilmentId } as const;
    await this.ports.parcels.update(tx, id, { ...NO_LONGER_ATTEMPTED, ...sent });
    const order = { codOrderId, storeId };
    if (fulfilmentId !== null) await this.ports.fulfilments.ship(tx, { ...order, fulfilmentId, trackingNumber });
    const announced = { parcelId: id, orderId, carrierAccountId, trackingNumber, trackingStatus, dispatchedAt };
    return this.ports.announcer.dispatched(tx, { ...order, ...announced });
  }

  async fail(
    scope: TenantScope,
    parcelId: string,
    ownLease: Date | null,
    failureOf: (parcel: ParcelRecord) => ParcelFailure | null,
  ): Promise<FailedParcel | null> {
    return this.withLockedParcel(scope, parcelId, async (tx, parcel) => {
      if (parcel.trackingNumber !== null || !this.isHeldByCallerOrNobody(parcel, ownLease)) return null;
      const failure = failureOf(parcel);
      if (failure === null) return null;
      const { codOrderId, storeId, fulfilmentId } = parcel;
      const reason = reasonForMerchant(failure);
      const { detail: reasonDetail, callStartedAt } = failure;
      const stateAt = this.ports.now();
      const patch = { ...NO_LONGER_ATTEMPTED, state: 'failed', stateAt, reason, reasonDetail, callStartedAt } as const;
      await this.ports.parcels.update(tx, parcelId, patch);
      if (fulfilmentId !== null) await this.ports.fulfilments.release(tx, { codOrderId, storeId, fulfilmentId });
      return { parcel, reason };
    });
  }

  abandon(scope: TenantScope, parcelId: string): Promise<FailedParcel | null> {
    return this.fail(scope, parcelId, null, (parcel) => {
      const isOldEnoughToGiveUp = this.ports.now().getTime() - parcel.stateAt.getTime() >= DISPATCH_GIVE_UP_MS;
      if (carrierMayHaveIt(parcel) || !isOldEnoughToGiveUp) return null;
      return { reason: 'dispatchFailed', detail: null, callStartedAt: null };
    });
  }

  private isHeldByCallerOrNobody({ claimedUntil }: ParcelRecord, ownLease: Date | null): boolean {
    if (ownLease !== null) return claimedUntil?.getTime() === ownLease.getTime();
    return claimedUntil === null || claimedUntil <= this.ports.now();
  }

  private withLockedParcel<T>(
    scope: TenantScope,
    parcelId: string,
    work: (tx: TenantScope, parcel: ParcelRecord) => Promise<T | null>,
    requiredState: ParcelState = 'dispatching',
  ): Promise<T | null> {
    return this.ports.transactions.run(scope, async (tx) => {
      const seen = await this.ports.parcels.find(tx, parcelId);
      if (seen?.state !== requiredState) return null;
      const held: { parcel: ParcelRecord | null; result: T | null } = { parcel: null, result: null };
      await inOrderLockOrder({
        orderRows: () => this.ports.fulfilments.lock(tx, seen),
        parcelRows: async () => {
          held.parcel = await this.ports.parcels.lock(tx, parcelId);
        },
        stock: async () => {
          if (held.parcel?.state === requiredState) held.result = await work(tx, held.parcel);
        },
      });
      return held.result;
    });
  }
}
