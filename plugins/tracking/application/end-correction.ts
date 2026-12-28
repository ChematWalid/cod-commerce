import type { CorrectedParcelEnd, ParcelEventSource } from '@cod/shared';
import { parcelEndOf, sinceBefore } from '../domain/end-correction';
import type {
  ParcelEndActivity,
  ParcelEvents,
  ReopenedOrders,
  TrackedParcels,
} from '../domain/ports/apply-parcel-event.port';
import type { CorrectedReturns } from '../domain/ports/corrected-returns.port';
import type { HeardOfParcel, ParcelEnds, RecordedEnd } from '../domain/ports/parcel-ends.port';
import type { EndCorrectionSignals } from '../domain/ports/signals.port';
import type { Held, ParcelMover } from './parcel-mover';

export interface EndCorrectionPorts {
  readonly parcels: Pick<TrackedParcels, 'update'>;
  readonly history: Pick<HeardOfParcel, 'inOrderHeard'>;
  readonly ends: Pick<ParcelEnds, 'correct'>;
  readonly orders: ReopenedOrders;
  readonly events: Pick<ParcelEvents, 'endCorrected'>;
  readonly returns: Pick<CorrectedReturns, 'settle'>;
  readonly activity: Pick<ParcelEndActivity, 'corrected'>;
  readonly signals: EndCorrectionSignals;
  readonly now: () => Date;
}

export interface Correction {
  readonly to: CorrectedParcelEnd;
  readonly note: string | null;
  readonly reverseReturnIds: readonly string[];
}

interface Corrector {
  readonly source: ParcelEventSource;
  readonly actorId: number | null;
}

/**
 * Corrects the recorded end of a parcel held under its locks (D6130): it is back at the stage before, then ends as it
 * really did through the ordinary path. The caller asked first which returns it contradicts.
 */
export class EndCorrection {
  constructor(
    private readonly ports: EndCorrectionPorts,
    private readonly mover: Pick<ParcelMover, 'move'>,
  ) {}

  async correct(held: Held, end: RecordedEnd, { to, note, reverseReturnIds }: Correction): Promise<void> {
    const { tx, parcel, input } = held;
    const by: Corrector = { source: input.source, actorId: input.actorId ?? null };
    const { codOrderId, storeId, id: parcelId } = parcel;
    const recordedAt = this.ports.now();
    await this.ports.ends.correct(tx, {
      ...{ endId: end.id, parcelId, storeId, to, note, correctedAt: recordedAt },
      ...by,
    });
    const before = await this.putBack(held, end, recordedAt);
    await this.ports.orders.reopen(tx, parcel, by);
    await this.ports.events.endCorrected(tx, {
      ...{ endId: end.id, parcelId, codOrderId, storeId, orderId: parcel.orderId },
      ...{ carrierAccountId: parcel.carrierAccountId, from: end.end, to, source: by.source },
      ...{ endedAt: end.endedAt.toISOString(), recordedAt: recordedAt.toISOString() },
    });
    const status = parcelEndOf(to);
    if (status !== null) {
      const at = new Date(Math.min(Math.max(input.occurredAt.getTime(), before.since.getTime()), recordedAt.getTime()));
      await this.mover.move({ ...held, parcel: before.parcel }, { status, at });
    }
    const staff = by.source === 'staff' ? { actorId: by.actorId } : null;
    await this.ports.returns.settle(tx, { codOrderId, storeId, to, endId: end.id, reverseReturnIds, staff });
    if (staff !== null) await this.ports.activity.corrected(tx, parcel);
    this.ports.signals.endCorrected({ businessId: tx.businessId, parcelId, source: by.source, from: end.end, to });
  }

  private async putBack({ tx, parcel }: Held, end: RecordedEnd, now: Date) {
    const since = sinceBefore(end, await this.ports.history.inOrderHeard(tx, parcel.id), parcel.dispatchedAt);
    const trackingStatus = end.stageBefore;
    const reopenedAt = end.source === 'carrier' ? now : null;
    const back = {
      ...{ trackingStatus, lastEventAt: since, disputedAt: null, checksStoppedAt: null },
      reopenedAt,
    } as const;
    await this.ports.parcels.update(tx, parcel.id, { ...back, nextCheckAt: null });
    await this.ports.orders.takeBackEnd(tx, parcel.codOrderId, { trackingStatus, trackingStatusSince: since });
    return { parcel: { ...parcel, ...back }, since };
  }
}
