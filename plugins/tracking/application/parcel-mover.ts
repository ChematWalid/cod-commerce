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

export interface ParcelMoverPorts {
  readonly parcels: Pick<TrackedParcels, 'update'>;
  readonly orders: Pick<TrackedOrders, 'copy' | 'finish'>;
  readonly history: Pick<ParcelHistory, 'append'>;
  readonly ends: Pick<ParcelEnds, 'record'>;
  readonly events: Pick<ParcelEvents, 'statusChanged'>;
  readonly activity: Pick<ParcelEndActivity, 'markedLost'>;
}

export type HeardEvent = Omit<ParcelEventInput, 'status'> & {
  readonly status: TrackingStatus | null;
  readonly reason?: string | null;
};

/** One event on a parcel held under its locks. */
export interface Held {
  readonly tx: TenantScope;
  readonly parcel: TrackedParcel;
  readonly input: HeardEvent;
}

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

const endOf = ({ parcel, input }: Held, end: ParcelEnd, endedAt: Date): NewParcelEnd => ({
  parcelId: parcel.id,
  storeId: parcel.storeId,
  codOrderId: parcel.codOrderId,
  end,
  endedAt,
  source: input.source,
  rawStatus: input.rawStatus,
  actorId: input.actorId ?? null,
  reason: input.reason ?? null,
  stageBefore: parcel.trackingStatus ?? STAGE_AT_DISPATCH,
});

export const rawOf = ({ rawStatus }: HeardEvent) => (rawStatus === null ? {} : { rawStatus });
export const rawCopyOf = ({ rawStatus }: HeardEvent) => (rawStatus === null ? {} : { rawTrackingStatus: rawStatus });

const endCopyOf = (end: ParcelEnd, at: Date, endId: string): TrackedOrderCopy =>
  ({
    delivered: { deliveredAt: at, endId },
    returned: { returnedAt: at, endId },
    lost: { lostAt: at, endId },
  })[end];

/** Writes that a parcel changed stage: the parcel, its history, its end, the order's copy and move, and the event. */
export class ParcelMover {
  constructor(private readonly ports: ParcelMoverPorts) {}

  async move(held: Held, { status, at }: Pick<ParcelEventJudgement, 'status' | 'at'>): Promise<void> {
    const { tx, parcel, input } = held;
    // A parcel that moves is at the carrier, whatever was heard before, so it is polled again.
    const moved = { trackingStatus: status, lastEventAt: at, carrierDeletedAt: null, reopenedAt: null } as const;
    await this.ports.parcels.update(tx, parcel.id, { ...moved, ...rawOf(input) });
    await this.ports.history.append(tx, rowOf(held, { status, at }, null));
    const endId = isParcelEnd(status) ? await this.ports.ends.record(tx, endOf(held, status, at)) : null;
    const ended = isParcelEnd(status) && endId !== null ? endCopyOf(status, at, endId) : {};
    const copy = { trackingStatus: status, trackingStatusSince: at, lateSince: null, ...ended, ...rawCopyOf(input) };
    await this.ports.orders.copy(tx, parcel.codOrderId, copy);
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
    if (status === 'lost') await this.ports.activity.markedLost(tx, parcel);
  }
}
