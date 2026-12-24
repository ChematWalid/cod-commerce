import { type DispatchReason, inOrderLockOrder, type TenantScope } from '@cod/shared';
import { DISPATCH_GIVE_UP_MS, DISPATCH_LEASE_MS } from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import type { DispatchAnnouncer, OrderFulfilments, ParcelStore, ShippedOrder } from '../domain/ports/dispatch-job.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';

/** A parcel this job holds until `lease`, with its fulfilment open. */
export interface ParcelClaim {
  readonly parcel: ParcelRecord;
  readonly lease: Date;
}

/** What taking a parcel came to; null: another job holds it, or it is over. */
export type Claiming =
  { readonly kind: 'claimed'; readonly claim: ParcelClaim } | ({ readonly kind: 'refused' } & FailedParcel) | null;

/** A parcel that ended without a carrier. */
export interface FailedParcel {
  readonly parcel: ParcelRecord;
  readonly reason: DispatchReason;
}

/** Why a parcel ends, and what is known of its last call: null only when the carrier certainly has nothing (B1). */
export interface ParcelFailure {
  readonly reason: DispatchReason;
  readonly detail: string | null;
  readonly callStartedAt: Date | null;
}

/** What {@link ParcelSettlement} works with; every port joins the transaction. */
export interface SettlementPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: ParcelStore;
  readonly fulfilments: OrderFulfilments;
  readonly announcer: DispatchAnnouncer;
  readonly now: () => Date;
}

/** Whatever made it end, a parcel the carrier may have is `carrierNoAnswer`: that is what the merchant must know (B1). */
const reasonOf = ({ reason, callStartedAt }: Pick<ParcelFailure, 'reason' | 'callStartedAt'>): DispatchReason =>
  callStartedAt === null ? reason : 'carrierNoAnswer';

const ended = { claimedUntil: null, nextAttemptAt: null } as const;

/**
 * The transactions of a parcel's dispatch (B1, B2). Each locks the order row, then the parcel, then what Vendure
 * takes (`ORDER_LOCK_ORDER`), and does nothing once the parcel left `dispatching`, so each ending happens once.
 */
export class ParcelSettlement {
  constructor(private readonly ports: SettlementPorts) {}

  /**
   * Takes the parcel for {@link DISPATCH_LEASE_MS} and opens its order's fulfilment, or ends the parcel with why the
   * order cannot go. Until the lease is over no other job works on it; a job that dies leaves it to the reconciler.
   */
  async claim(scope: TenantScope, parcelId: string): Promise<Claiming> {
    return this.withParcel(scope, parcelId, async (tx, parcel) => {
      const now = this.ports.now();
      if (parcel.claimedUntil !== null && parcel.claimedUntil > now) return null;
      const opening = await this.ports.fulfilments.open(tx, parcel);
      // One the carrier accepted is recorded whatever became of the order.
      if (opening.kind === 'refused' && parcel.trackingNumber === null) {
        const { codOrderId, storeId, fulfilmentId, callStartedAt } = parcel;
        const reason = reasonOf({ reason: opening.reason, callStartedAt });
        if (fulfilmentId !== null) await this.ports.fulfilments.release(tx, { codOrderId, storeId, fulfilmentId });
        await this.ports.parcels.update(tx, parcelId, { ...ended, state: 'failed', stateAt: now, reason });
        return { kind: 'refused', parcel, reason };
      }
      const lease = new Date(now.getTime() + DISPATCH_LEASE_MS);
      const fulfilmentId = opening.kind === 'opened' ? opening.fulfilmentId : parcel.fulfilmentId;
      const taken = { fulfilmentId, claimedUntil: lease, nextAttemptAt: lease };
      await this.ports.parcels.update(tx, parcelId, taken);
      return { kind: 'claimed', claim: { parcel: { ...parcel, ...taken }, lease } };
    });
  }

  /**
   * Ships the order of a parcel the carrier accepted, and tells the platform once; null when that is done already. It is
   * at the carrier whatever an admin did to the order meanwhile, so it always ends `dispatched`; only a fulfilment
   * cancelled alone is opened again, so the order still ships.
   */
  async ship(scope: TenantScope, parcelId: string): Promise<ShippedOrder | null> {
    return this.withParcel(scope, parcelId, async (tx, parcel) => {
      const { id, codOrderId, storeId, orderId, carrierAccountId, trackingNumber } = parcel;
      if (trackingNumber === null) return null;
      const opening = await this.ports.fulfilments.open(tx, parcel);
      const fulfilmentId = opening.kind === 'opened' ? opening.fulfilmentId : parcel.fulfilmentId;
      if (fulfilmentId === null) return null;
      const dispatchedAt = this.ports.now();
      const trackingStatus = parcel.trackingStatus ?? 'to-desk';
      const sent = { state: 'dispatched', stateAt: dispatchedAt, dispatchedAt, trackingStatus, fulfilmentId } as const;
      await this.ports.parcels.update(tx, id, { ...ended, ...sent });
      const order = { codOrderId, storeId };
      await this.ports.fulfilments.ship(tx, { ...order, fulfilmentId, trackingNumber });
      const announced = { parcelId: id, orderId, carrierAccountId, trackingNumber, trackingStatus, dispatchedAt };
      return this.ports.announcer.dispatched(tx, { ...order, ...announced });
    });
  }

  /**
   * Ends a parcel the carrier did not take and gives the order its units back. `lease` is the caller's own, or null
   * for the reconciler, which acts only once nobody holds the parcel. Null when someone else does, or it was accepted.
   */
  async fail(
    scope: TenantScope,
    parcelId: string,
    lease: Date | null,
    failureOf: (parcel: ParcelRecord) => ParcelFailure | null,
  ): Promise<FailedParcel | null> {
    return this.withParcel(scope, parcelId, async (tx, parcel) => {
      if (parcel.trackingNumber !== null || !this.mayEnd(parcel, lease)) return null;
      const failure = failureOf(parcel);
      if (failure === null) return null;
      const { codOrderId, storeId, fulfilmentId } = parcel;
      if (fulfilmentId !== null) await this.ports.fulfilments.release(tx, { codOrderId, storeId, fulfilmentId });
      const reason = reasonOf(failure);
      const { detail: reasonDetail, callStartedAt } = failure;
      const stateAt = this.ports.now();
      const patch = { ...ended, state: 'failed', stateAt, reason, reasonDetail, callStartedAt } as const;
      await this.ports.parcels.update(tx, parcelId, patch);
      return { parcel, reason };
    });
  }

  /**
   * Ends a parcel whose attempts keep failing on our side, once it is {@link DISPATCH_GIVE_UP_MS} old (issue 627).
   * Only one the carrier certainly has nothing of; null when it stays.
   */
  abandon(scope: TenantScope, parcelId: string): Promise<FailedParcel | null> {
    return this.fail(scope, parcelId, null, ({ callStartedAt, stateAt }) =>
      callStartedAt === null && this.ports.now().getTime() - stateAt.getTime() >= DISPATCH_GIVE_UP_MS
        ? { reason: 'dispatchFailed', detail: null, callStartedAt }
        : null,
    );
  }

  private mayEnd({ claimedUntil }: ParcelRecord, lease: Date | null): boolean {
    if (lease !== null) return claimedUntil?.getTime() === lease.getTime();
    return claimedUntil === null || claimedUntil <= this.ports.now();
  }

  /** Runs `work` on the locked parcel while it is still `dispatching`; null when it is not, or is another business's. */
  private withParcel<T>(
    scope: TenantScope,
    parcelId: string,
    work: (tx: TenantScope, parcel: ParcelRecord) => Promise<T | null>,
  ): Promise<T | null> {
    return this.ports.transactions.run(scope, async (tx) => {
      const seen = await this.ports.parcels.find(tx, parcelId);
      if (seen?.state !== 'dispatching') return null;
      const held: { parcel: ParcelRecord | null; result: T | null } = { parcel: null, result: null };
      await inOrderLockOrder({
        orderRows: () => this.ports.fulfilments.lock(tx, seen),
        parcelRows: async () => {
          held.parcel = await this.ports.parcels.lock(tx, parcelId);
        },
        stock: async () => {
          if (held.parcel?.state === 'dispatching') held.result = await work(tx, held.parcel);
        },
      });
      return held.result;
    });
  }
}
