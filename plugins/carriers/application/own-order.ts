import type { SentOrder, TenantScope } from '@cod/shared';
import { OUTDATED_DETAIL } from '../domain/constants';
import { OwnOrderFailedError } from '../domain/errors';
import type { ParcelRecord, SentParcel } from '../domain/parcel';
import type { AcceptedParcel } from '../domain/ports/dispatch-job.port';
import type { DispatchOrigins } from '../domain/ports/dispatch-origins.port';
import type { FoundParcelOrders, MadeOrder } from '../domain/ports/found-parcel-orders.port';
import type { TakeoverSignals } from '../domain/ports/takeover.port';
import type { ParcelSteps } from './parcel-steps';

export interface OwnOrderPorts {
  readonly orders: FoundParcelOrders;
  readonly steps: ParcelSteps;
  readonly parcels: { insertSent(scope: TenantScope, parcel: SentParcel): Promise<ParcelRecord> };
  readonly origins: Pick<DispatchOrigins, 'originOf' | 'remember'>;
  readonly signals: Pick<TakeoverSignals, 'ownOrder'>;
  readonly nextId: () => string;
  readonly isNumberTaken: (error: unknown) => boolean;
}

export type OwnOrderPlan =
  | { readonly kind: 'possible'; readonly sent: SentOrder }
  | { readonly kind: 'productDeleted' }
  | { readonly kind: 'siblingLeaving' }
  | { readonly kind: 'none' };

interface FoundAt {
  readonly parcel: ParcelRecord;
  readonly accepted: AcceptedParcel;
  readonly sent: SentOrder;
}

export class OwnOrder {
  constructor(private readonly ports: OwnOrderPorts) {}

  lockExchanged(tx: TenantScope, { codOrderId, storeId }: ParcelRecord): Promise<void> {
    return this.ports.orders.lockExchanged(tx, { codOrderId, storeId });
  }

  async planFor(scope: TenantScope, parcel: ParcelRecord, ofOrder: readonly ParcelRecord[]): Promise<OwnOrderPlan> {
    const sent = await this.sentWith(scope, parcel);
    if (sent === null) return { kind: 'none' };
    if (ofOrder.some(({ state }) => state === 'dispatching')) return { kind: 'siblingLeaving' };
    const canMake = await this.ports.orders.canMake(scope, parcel.storeId, sent);
    return canMake ? { kind: 'possible', sent } : { kind: 'productDeleted' };
  }

  async sentWith(
    scope: TenantScope,
    { sentOrder, neverSentAt, codOrderId, storeId, fulfilmentId }: ParcelRecord,
  ): Promise<SentOrder | null> {
    if (sentOrder !== null || neverSentAt !== null || fulfilmentId === null) return sentOrder;
    return this.ports.orders.sentWith(scope, { codOrderId, storeId, fulfilmentId });
  }

  async make(tx: TenantScope, found: FoundAt): Promise<MadeOrder> {
    try {
      return await this.ports.signals.ownOrder(() => this.makeFor(tx, found));
    } catch (error: unknown) {
      if (this.ports.isNumberTaken(error)) throw error;
      throw new OwnOrderFailedError({ id: found.parcel.id, businessId: tx.businessId }, error);
    }
  }

  private async makeFor(tx: TenantScope, { parcel, accepted, sent }: FoundAt): Promise<MadeOrder> {
    const { storeId, codOrderId, carrierAccountId } = parcel;
    const { trackingNumber, carrierParcelId, trackingStatus } = accepted;
    const originId = await this.ports.origins.originOf(tx, parcel);
    const from = { storeId, carrierAccountId, trackingNumber, originId, sent };
    const made = await this.ports.orders.make(tx, { ...from, originalId: codOrderId });
    const { codOrderId: madeId, fulfilmentId } = made;
    const countedOut = await this.ports.steps.keepCounted(tx, parcel, { codOrderId: madeId, fulfilmentId });
    await this.sendOff(tx, parcel, made, { accepted, originId });
    await this.ports.steps.ports.parcels.update(tx, parcel.id, {
      ...{ foundNumber: trackingNumber, carrierParcelId, trackingStatus },
      ...{ ownOrderId: made.codOrderId, sentOrder: null },
    });
    await this.ports.steps.releaseUnlessHeld(tx, parcel);
    return { ...made, shortVariantIds: made.shortVariantIds.filter((id) => !countedOut.includes(id)) };
  }

  private async sendOff(
    tx: TenantScope,
    {
      storeId,
      carrierAccountId,
      batchId,
      reference,
      inputHash,
      loginStamp,
      openingAllowed,
      reasonDetail,
    }: ParcelRecord,
    { codOrderId, orderId, fulfilmentId }: MadeOrder,
    { accepted, originId }: { readonly accepted: AcceptedParcel; readonly originId: string | null },
  ): Promise<void> {
    const { trackingNumber, carrierParcelId, trackingStatus } = accepted;
    const id = this.ports.nextId();
    const parcel = await this.ports.parcels.insertSent(tx, {
      ...{ id, storeId, codOrderId, orderId, carrierAccountId, batchId, reference, fulfilmentId },
      ...{ inputHash, loginStamp, openingAllowed, trackingNumber, carrierParcelId, trackingStatus },
      reasonDetail: reasonDetail === OUTDATED_DETAIL ? OUTDATED_DETAIL : null,
    });
    if (originId !== null) await this.ports.origins.remember(tx, [{ parcelId: id, codOrderId, storeId, originId }]);
    await this.ports.steps.sendOff(tx, { ...parcel, fulfilmentId, trackingNumber });
  }
}

export async function notingWhenOwnOrderFails<T>(
  attempt: (isNoteOnly: boolean) => Promise<T>,
  failed: (error: OwnOrderFailedError) => void,
): Promise<T> {
  try {
    return await attempt(false);
  } catch (error: unknown) {
    if (!(error instanceof OwnOrderFailedError)) throw error;
    failed(error);
    return attempt(true);
  }
}
