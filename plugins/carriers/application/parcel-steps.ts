import { inOrderLockOrder, type ParcelState, type TenantScope } from '@cod/shared';
import { isLiveParcel, type ParcelRecord } from '../domain/parcel';
import type {
  DispatchAnnouncer,
  OrderFulfilments,
  OrderParcels,
  ParcelStore,
  ShippedOrder,
} from '../domain/ports/dispatch-job.port';
import type { DispatchOrigins, ParcelBeside } from '../domain/ports/dispatch-origins.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';
import { holdingUnitsOf } from '../domain/unanswered';

export interface ParcelStepPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: ParcelStore & Pick<OrderParcels, 'ofOrders'>;
  readonly fulfilments: OrderFulfilments;
  readonly origins: Pick<DispatchOrigins, 'originOf' | 'wentOut' | 'keepCounted' | 'neverLeft'>;
  readonly announcer: DispatchAnnouncer;
  readonly now: () => Date;
}

export interface LockedParcel {
  readonly parcelId: string;
  readonly state: ParcelState;
  readonly lockBefore?: (tx: TenantScope, parcel: ParcelRecord) => Promise<void>;
}

export const NO_LONGER_ATTEMPTED = { claimedUntil: null, nextAttemptAt: null } as const;

const isKnownAtCarrier = ({ trackingNumber, ownOrderId }: ParcelRecord): boolean =>
  trackingNumber !== null || ownOrderId !== null;

const mayHaveTheUnits = (other: ParcelRecord, ofOrder: readonly ParcelRecord[]): boolean =>
  isKnownAtCarrier(other) || isLiveParcel(other) || holdingUnitsOf(ofOrder).some(({ id }) => id === other.id);

const namedBy = (parcels: readonly ParcelRecord[]): ReadonlySet<string> =>
  new Set(parcels.flatMap(({ fulfilmentId }) => (fulfilmentId === null ? [] : [fulfilmentId])));

type SentParcel = ParcelRecord & { readonly fulfilmentId: string };
type LeavingParcel = SentParcel & { readonly trackingNumber: string };

export class ParcelSteps {
  constructor(readonly ports: ParcelStepPorts) {}

  withLocked<T>(
    scope: TenantScope,
    { parcelId, state, lockBefore }: LockedParcel,
    work: (tx: TenantScope, parcel: ParcelRecord) => Promise<T | null>,
  ): Promise<T | null> {
    const { transactions, parcels, fulfilments } = this.ports;
    return transactions.run(scope, async (tx) => {
      const seen = await parcels.find(tx, parcelId);
      if (seen?.state !== state) return null;
      const held: { parcel: ParcelRecord | null; result: T | null } = { parcel: null, result: null };
      await inOrderLockOrder({
        orderRows: async () => {
          await lockBefore?.(tx, seen);
          await fulfilments.lock(tx, seen);
        },
        parcelRows: async () => {
          held.parcel = await parcels.lock(tx, parcelId);
        },
        stock: async () => {
          if (held.parcel?.state === state) held.result = await work(tx, held.parcel);
        },
      });
      return held.result;
    });
  }

  async openAtOrigin(tx: TenantScope, parcel: ParcelRecord): ReturnType<OrderFulfilments['open']> {
    const originId = await this.ports.origins.originOf(tx, parcel);
    const opening = await this.ports.fulfilments.open(tx, { ...parcel, originId });
    if (opening.kind === 'opened') await this.wentOut(tx, parcel, opening.fulfilmentId);
    return opening;
  }

  async openAsSentAtOrigin(tx: TenantScope, parcel: SentParcel): ReturnType<OrderFulfilments['openAsSent']> {
    const { codOrderId, storeId, fulfilmentId } = parcel;
    const originId = await this.ports.origins.originOf(tx, parcel);
    const opening = await this.ports.fulfilments.openAsSent(tx, { codOrderId, storeId, fulfilmentId, originId });
    if (opening.kind === 'opened') await this.wentOut(tx, parcel, opening.fulfilmentId);
    return opening;
  }

  private wentOut(tx: TenantScope, { id: parcelId, storeId }: ParcelRecord, fulfilmentId: string): Promise<void> {
    return this.ports.origins.wentOut(tx, { parcelId, storeId, fulfilmentId });
  }

  async keepCounted(
    tx: TenantScope,
    parcel: ParcelRecord,
    { codOrderId, fulfilmentId }: Pick<SentParcel, 'codOrderId' | 'fulfilmentId'>,
  ): Promise<readonly string[]> {
    const beside = await this.besideThose(tx, parcel, isKnownAtCarrier);
    return this.ports.origins.keepCounted(tx, { ...beside, codOrderId, fulfilmentId });
  }

  private async besideThose(
    tx: TenantScope,
    { id: parcelId, storeId, codOrderId }: ParcelRecord,
    isAmong: (other: ParcelRecord, ofOrder: readonly ParcelRecord[]) => boolean,
  ): Promise<ParcelBeside> {
    const ofOrder = await this.ports.parcels.ofOrders(tx, [codOrderId]);
    const others = ofOrder.filter((other) => other.id !== parcelId && isAmong(other, ofOrder));
    const originId = await this.ports.origins.originOf(tx, { id: parcelId, storeId });
    return { parcelId, storeId, codOrderId, originId, otherParcelIds: others.map(({ id }) => id) };
  }

  async sendOff(tx: TenantScope, parcel: LeavingParcel): Promise<ShippedOrder> {
    const { id, codOrderId, storeId, orderId, carrierAccountId, trackingNumber, fulfilmentId } = parcel;
    const dispatchedAt = this.ports.now();
    const trackingStatus = parcel.trackingStatus ?? 'to-desk';
    const sent = { state: 'dispatched', stateAt: dispatchedAt, dispatchedAt, trackingStatus, fulfilmentId } as const;
    await this.ports.parcels.update(tx, id, { ...NO_LONGER_ATTEMPTED, ...sent });
    const order = { codOrderId, storeId };
    await this.ports.fulfilments.ship(tx, { ...order, fulfilmentId, trackingNumber });
    const announced = { parcelId: id, orderId, carrierAccountId, trackingNumber, trackingStatus, dispatchedAt };
    return this.ports.announcer.dispatched(tx, { ...order, ...announced });
  }

  async releaseNeverSent(tx: TenantScope, parcel: ParcelRecord): Promise<void> {
    await this.releaseUnlessHeld(tx, parcel);
    const ofOrder = await this.ports.parcels.ofOrders(tx, [parcel.codOrderId]);
    if (holdingUnitsOf(ofOrder).some(({ id }) => id === parcel.id)) return;
    await this.ports.origins.neverLeft(tx, await this.besideThose(tx, parcel, mayHaveTheUnits));
  }

  async releaseUnlessHeld(tx: TenantScope, { codOrderId, storeId }: ParcelRecord): Promise<void> {
    const ofOrder = await this.ports.parcels.ofOrders(tx, [codOrderId]);
    if (ofOrder.some(isLiveParcel)) return;
    const held = namedBy(holdingUnitsOf(ofOrder));
    for (const fulfilmentId of namedBy(ofOrder)) {
      if (held.has(fulfilmentId)) continue;
      await this.ports.fulfilments.release(tx, { codOrderId, storeId, fulfilmentId });
    }
  }
}
