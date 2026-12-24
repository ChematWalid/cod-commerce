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
import type { SharedAccounts } from '../domain/ports/order-carrier.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';
import { mayBeTakenOver } from '../domain/unanswered';

/** A parcel this job holds until `lease`, with its fulfilment open. */
export interface ParcelClaim {
  readonly parcel: ParcelRecord;
  readonly lease: Date;
}

/** What taking a parcel came to; null: another job holds it, or it is over. */
export type Claiming =
  { readonly kind: 'claimed'; readonly claim: ParcelClaim } | ({ readonly kind: 'refused' } & FailedParcel) | null;

/** How {@link ParcelSettlement.takeOver} treats the version of the order the carrier's parcel is of. */
export interface VersionRule {
  /** Whether it may be an older one; asked inside the transaction, with the order's row locked. */
  readonly isOutdated: (tx: TenantScope, parcel: ParcelRecord) => Promise<boolean>;
  /** A parcel of an older version is recorded all the same, as one the carrier reports on is moving. */
  readonly takesOutdated: boolean;
}

/** A parcel taken over, and whether it may be of an older version of the order. */
export type TakenOver = ShippedOrder & { readonly outdated: boolean };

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
      if (parcel.trackingNumber === null) return null;
      const fulfilmentId = await this.fulfilmentOf(tx, parcel);
      if (fulfilmentId === null) return null;
      return this.sendOff(tx, { ...parcel, trackingNumber: parcel.trackingNumber, fulfilmentId });
    });
  }

  /**
   * Makes a parcel found at the carrier its order's parcel: the number is saved, the mark cleared and it is shipped as
   * one just accepted (issue 662). Null when it may no longer be, its account was
   * deleted, or another live parcel has the number. Its version is judged under the order's lock, so an edit cannot commit between the judgement and the shipment.
   */
  async takeOver(
    scope: TenantScope,
    parcelId: string,
    found: AcceptedParcel,
    version: VersionRule,
  ): Promise<TakenOver | 'leftOutdated' | null> {
    const takeOne = async (tx: TenantScope, parcel: ParcelRecord): Promise<TakenOver | 'leftOutdated' | null> => {
      const { parcels } = this.ports;
      if (!mayBeTakenOver(parcel, await parcels.ofOrders(tx, [parcel.codOrderId]))) return null;
      // After the order and the parcel, as every flow takes it: a delete of the account waits, or was first.
      if (!(await this.ports.accounts.share(tx, parcel.carrierAccountId))) return null;
      const { trackingNumber } = found;
      if ((await parcels.ofTracking(tx, parcel.carrierAccountId, [trackingNumber])).length > 0) return null;
      const outdated = await version.isOutdated(tx, parcel);
      if (outdated && !version.takesOutdated) return 'leftOutdated';
      const patch = { ...found, reason: null, reasonDetail: outdated ? OUTDATED_DETAIL : null, callStartedAt: null };
      await parcels.update(tx, parcel.id, patch);
      const fulfilmentId = await this.fulfilmentOf(tx, parcel);
      const shipped = await this.sendOff(tx, { ...parcel, ...patch, fulfilmentId });
      // The order did not follow its parcel: the member is told on the order, unless already told of its amount.
      if (shipped.heldIn !== null && !outdated) {
        await parcels.update(tx, parcel.id, { reasonDetail: NOT_SHIPPED_DETAIL });
      }
      return { ...shipped, outdated };
    };
    return this.withParcel(scope, parcelId, takeOne, 'failed');
  }

  /** The order's open fulfilment, or the one the parcel had when nothing can be opened. */
  private async fulfilmentOf(tx: TenantScope, parcel: ParcelRecord): Promise<string | null> {
    const opening = await this.ports.fulfilments.open(tx, parcel);
    return opening.kind === 'opened' ? opening.fulfilmentId : parcel.fulfilmentId;
  }

  private async sendOff(tx: TenantScope, parcel: ParcelRecord & { trackingNumber: string }): Promise<ShippedOrder> {
    const { id, codOrderId, storeId, orderId, carrierAccountId, trackingNumber, fulfilmentId } = parcel;
    const dispatchedAt = this.ports.now();
    const trackingStatus = parcel.trackingStatus ?? 'to-desk';
    const sent = { state: 'dispatched', stateAt: dispatchedAt, dispatchedAt, trackingStatus, fulfilmentId } as const;
    await this.ports.parcels.update(tx, id, { ...ended, ...sent });
    const order = { codOrderId, storeId };
    if (fulfilmentId !== null) await this.ports.fulfilments.ship(tx, { ...order, fulfilmentId, trackingNumber });
    const announced = { parcelId: id, orderId, carrierAccountId, trackingNumber, trackingStatus, dispatchedAt };
    return this.ports.announcer.dispatched(tx, { ...order, ...announced });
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

  /** Runs `work` on the locked parcel while it is still in `state`; null when it is not, or is another business's. */
  private withParcel<T>(
    scope: TenantScope,
    parcelId: string,
    work: (tx: TenantScope, parcel: ParcelRecord) => Promise<T | null>,
    state: ParcelState = 'dispatching',
  ): Promise<T | null> {
    return this.ports.transactions.run(scope, async (tx) => {
      const seen = await this.ports.parcels.find(tx, parcelId);
      if (seen?.state !== state) return null;
      const held: { parcel: ParcelRecord | null; result: T | null } = { parcel: null, result: null };
      await inOrderLockOrder({
        orderRows: () => this.ports.fulfilments.lock(tx, seen),
        parcelRows: async () => {
          held.parcel = await this.ports.parcels.lock(tx, parcelId);
        },
        stock: async () => {
          if (held.parcel?.state === state) held.result = await work(tx, held.parcel);
        },
      });
      return held.result;
    });
  }
}
