import {
  isParcelEnd,
  type ParcelEnd,
  type ParcelEventJudgement,
  type TenantScope,
  type TrackingStatus,
} from '@cod/shared';
import { STAGE_AT_DISPATCH } from '../domain/constants';
import type {
  ParcelEndActivity,
  ParcelEventInput,
  ParcelEvents,
  ParcelHistory,
  ParcelHistoryRow,
  TrackedOrderCopy,
  TrackedOrders,
  TrackedParcel,
  TrackedParcels,
} from '../domain/ports/apply-parcel-event.port';
import type { NewParcelEnd, ParcelEnds } from '../domain/ports/parcel-ends.port';
import type { LossSignals } from '../domain/ports/signals.port';

export interface ParcelMoverPorts {
  readonly parcels: Pick<TrackedParcels, 'update'>;
  readonly orders: Pick<TrackedOrders, 'copy' | 'finish'>;
  readonly history: Pick<ParcelHistory, 'append'>;
  readonly ends: Pick<ParcelEnds, 'record'>;
  readonly events: Pick<ParcelEvents, 'statusChanged'>;
  readonly activity: Pick<ParcelEndActivity, 'markedLost'>;
  readonly signals: LossSignals;
}

export type HeardEvent = Omit<ParcelEventInput, 'status'> & {
  readonly status: TrackingStatus | null;
  readonly reason?: string | null;
};

export interface Held {
  readonly tx: TenantScope;
  readonly parcel: TrackedParcel;
  readonly input: HeardEvent;
  readonly saidAt?: Date | null;
}

export interface HeldWord extends Held {
  readonly saidAt: Date | null;
}

export const isLate = ({ input, saidAt = null }: Held): boolean =>
  input.source === 'carrier' && saidAt !== null && input.occurredAt < saidAt;

export const rowOf = (
  { parcel, input }: Held,
  { status, at }: { status: TrackingStatus | null; at: Date },
  note: string | null,
): ParcelHistoryRow => ({
  parcelId: parcel.id,
  storeId: parcel.storeId,
  codOrderId: parcel.codOrderId,
  kind: note === null ? 'status' : 'note',
  status,
  rawStatus: input.rawStatus,
  occurredAt: at,
  source: input.source,
  actorId: input.actorId ?? null,
  note,
  driverPhone: input.driverPhone ?? null,
});

const endOf = (
  { parcel, input }: Held,
  end: ParcelEnd,
  { endedAt, recordedAt }: Pick<NewParcelEnd, 'endedAt' | 'recordedAt'>,
): NewParcelEnd => ({
  parcelId: parcel.id,
  storeId: parcel.storeId,
  codOrderId: parcel.codOrderId,
  end,
  endedAt,
  recordedAt,
  source: input.source,
  rawStatus: input.rawStatus,
  actorId: input.actorId ?? null,
  reason: input.reason ?? null,
  stageBefore: parcel.trackingStatus ?? STAGE_AT_DISPATCH,
});

export const NO_LONGER_REOPENED = { reopenedAt: null, disputedAt: null } as const;
const tellsAnEnd = ({ input: { status } }: Held): boolean => status !== null && isParcelEnd(status);
export const newWordOf = (held: Held): string | null =>
  isLate(held) && !tellsAnEnd(held) ? null : held.input.rawStatus;
export const rawOf = (held: Held) => {
  const rawStatus = newWordOf(held);
  return rawStatus === null ? {} : { rawStatus };
};
export const rawCopyOf = (held: Held) => {
  const rawTrackingStatus = newWordOf(held);
  return rawTrackingStatus === null ? {} : { rawTrackingStatus };
};

const endCopyOf = (end: ParcelEnd, at: Date, endId: string): TrackedOrderCopy =>
  ({
    delivered: { deliveredAt: at, endId },
    returned: { returnedAt: at, endId },
    lost: { lostAt: at, endId },
  })[end];

export class ParcelMover {
  constructor(private readonly ports: ParcelMoverPorts) {}

  async move(held: Held, { status, at }: Pick<ParcelEventJudgement, 'status' | 'at'>): Promise<void> {
    const { tx, parcel, input } = held;
    const moved = { trackingStatus: status, lastEventAt: at, carrierDeletedAt: null, ...NO_LONGER_REOPENED };
    await this.ports.parcels.update(tx, parcel.id, { ...moved, ...rawOf(held) });
    const recordedAt = await this.ports.history.append(tx, rowOf(held, { status, at }, null));
    const endId = isParcelEnd(status)
      ? await this.ports.ends.record(tx, endOf(held, status, { endedAt: at, recordedAt }))
      : null;
    const ended = isParcelEnd(status) && endId !== null ? endCopyOf(status, at, endId) : {};
    const copy = { trackingStatus: status, trackingStatusSince: at, lateSince: null, ...ended };
    await this.ports.orders.copy(tx, parcel.codOrderId, { ...copy, ...rawCopyOf(held) });
    if (isParcelEnd(status)) {
      await this.ports.orders.finish(tx, parcel, status, { source: input.source, actorId: input.actorId ?? null });
    }
    await this.ports.events.statusChanged(tx, {
      orderId: parcel.orderId,
      codOrderId: parcel.codOrderId,
      storeId: parcel.storeId,
      parcelId: parcel.id,
      from: parcel.trackingStatus ?? status,
      to: status,
      at: at.toISOString(),
      source: input.source,
      endId,
    });
    if (status !== 'lost') return;
    await this.ports.activity.markedLost(tx, parcel);
    this.ports.signals.markedLost();
  }
}
