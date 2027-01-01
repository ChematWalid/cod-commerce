import type { DispatchReason, TenantScope } from '@cod/shared';
import { DISPATCH_GIVE_UP_MS, DISPATCH_LEASE_MS } from '../domain/constants';
import { hasWaited, longestWaitOf } from '../domain/dispatch-wait';
import type { ParcelRecord } from '../domain/parcel';
import type { ShippedOrder } from '../domain/ports/dispatch-job.port';
import { NO_LONGER_ATTEMPTED, type ParcelSteps } from './parcel-steps';

export interface ParcelClaim {
  readonly parcel: ParcelRecord;
  readonly lease: Date;
}

type HeldElsewhereOrOver = null;

export type Claiming =
  | { readonly kind: 'claimed'; readonly claim: ParcelClaim }
  | ({ readonly kind: 'refused' } & FailedParcel)
  | HeldElsewhereOrOver;

export interface FailedParcel {
  readonly parcel: ParcelRecord;
  readonly reason: DispatchReason;
}

export interface ParcelFailure {
  readonly reason: DispatchReason;
  readonly detail: string | null;
  readonly callStartedAt: Date | null;
}

const carrierMayHaveIt = ({ callStartedAt }: Pick<ParcelFailure, 'callStartedAt'>): boolean => callStartedAt !== null;

const reasonForMerchant = (failure: Pick<ParcelFailure, 'reason' | 'callStartedAt'>): DispatchReason =>
  carrierMayHaveIt(failure) ? 'carrierNoAnswer' : failure.reason;

export class ParcelSettlement {
  constructor(private readonly steps: ParcelSteps) {}

  async claim(scope: TenantScope, parcelId: string): Promise<Claiming> {
    return this.steps.withLocked(scope, { parcelId, state: 'dispatching' }, async (tx, parcel) => {
      const now = this.steps.ports.now();
      if (parcel.claimedUntil !== null && parcel.claimedUntil > now) return null;
      const opening = await this.steps.openAtOrigin(tx, parcel);
      const isAcceptedByCarrier = parcel.trackingNumber !== null;
      if (opening.kind === 'refused' && !isAcceptedByCarrier) {
        const reason = reasonForMerchant({ reason: opening.reason, callStartedAt: parcel.callStartedAt });
        const ended = { ...NO_LONGER_ATTEMPTED, state: 'failed', stateAt: now, reason } as const;
        await this.steps.ports.parcels.update(tx, parcelId, ended);
        await this.steps.releaseUnlessHeld(tx, parcel);
        return { kind: 'refused', parcel, reason };
      }
      const lease = new Date(now.getTime() + DISPATCH_LEASE_MS);
      const fulfilmentId = opening.kind === 'opened' ? opening.fulfilmentId : parcel.fulfilmentId;
      const taken = { fulfilmentId, claimedUntil: lease, nextAttemptAt: lease };
      await this.steps.ports.parcels.update(tx, parcelId, taken);
      return { kind: 'claimed', claim: { parcel: { ...parcel, ...taken }, lease } };
    });
  }

  async ship(scope: TenantScope, parcelId: string): Promise<ShippedOrder | null> {
    return this.steps.withLocked(scope, { parcelId, state: 'dispatching' }, async (tx, parcel) => {
      if (parcel.trackingNumber === null) return null;
      const fulfilmentId = await this.openedOrPreviousFulfilmentOf(tx, parcel);
      if (fulfilmentId === null) return null;
      return this.steps.sendOff(tx, { ...parcel, trackingNumber: parcel.trackingNumber, fulfilmentId });
    });
  }

  private async openedOrPreviousFulfilmentOf(tx: TenantScope, parcel: ParcelRecord): Promise<string | null> {
    const opening = await this.steps.openAtOrigin(tx, parcel);
    return opening.kind === 'opened' ? opening.fulfilmentId : parcel.fulfilmentId;
  }

  async fail(
    scope: TenantScope,
    parcelId: string,
    ownLease: Date | null,
    failureOf: (parcel: ParcelRecord) => ParcelFailure | null,
  ): Promise<FailedParcel | null> {
    return this.steps.withLocked(scope, { parcelId, state: 'dispatching' }, async (tx, parcel) => {
      if (parcel.trackingNumber !== null || !this.isHeldByCallerOrNobody(parcel, ownLease)) return null;
      const failure = failureOf(parcel);
      if (failure === null) return null;
      const reason = reasonForMerchant(failure);
      const { detail: reasonDetail, callStartedAt } = failure;
      const stateAt = this.steps.ports.now();
      const patch = { ...NO_LONGER_ATTEMPTED, state: 'failed', stateAt, reason, reasonDetail, callStartedAt } as const;
      await this.steps.ports.parcels.update(tx, parcelId, patch);
      await this.steps.releaseUnlessHeld(tx, parcel);
      return { parcel, reason };
    });
  }

  endAfterError(scope: TenantScope, parcelId: string): Promise<FailedParcel | null> {
    return this.endIfWaited(scope, parcelId, () => DISPATCH_GIVE_UP_MS);
  }

  endOverdue(scope: TenantScope, parcelId: string): Promise<FailedParcel | null> {
    return this.endIfWaited(scope, parcelId, longestWaitOf);
  }

  async endInsteadOfPutOff(
    scope: TenantScope,
    { parcel, lease }: ParcelClaim,
    failure: ParcelFailure,
  ): Promise<FailedParcel | null> {
    const waiting = { stateAt: parcel.stateAt, callStartedAt: failure.callStartedAt };
    if (!hasWaited(waiting, this.steps.ports.now(), longestWaitOf(waiting))) return null;
    return this.fail(scope, parcel.id, lease, () => failure);
  }

  private endIfWaited(
    scope: TenantScope,
    parcelId: string,
    limitMsOf: (parcel: ParcelRecord) => number,
  ): Promise<FailedParcel | null> {
    return this.fail(scope, parcelId, null, (parcel) =>
      hasWaited(parcel, this.steps.ports.now(), limitMsOf(parcel))
        ? { reason: 'dispatchFailed', detail: null, callStartedAt: parcel.callStartedAt }
        : null,
    );
  }

  private isHeldByCallerOrNobody({ claimedUntil }: ParcelRecord, ownLease: Date | null): boolean {
    if (ownLease !== null) return claimedUntil?.getTime() === ownLease.getTime();
    return claimedUntil === null || claimedUntil <= this.steps.ports.now();
  }
}
