import { nameKey, type ParcelStatusEvent, TRACKING_STATUSES, type TrackingStatus } from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';
import { historyStep, parcelHistory } from './answers';

const raws = z.array(z.string().min(1));

/** Every status text the documents name (API-SOURCE.md); `unmapped` ones are known, and have no equal of ours. */
export const STATUS_TABLE = z
  .strictObject({ mapped: z.partialRecord(z.enum(TRACKING_STATUSES), raws), cancelled: raws, unmapped: raws })
  .parse(statusesData);

// By `nameKey`: the documents do not agree on accents, case and spaces.
const STATUS_OF: ReadonlyMap<string, TrackingStatus> = new Map(
  TRACKING_STATUSES.flatMap((status) =>
    (STATUS_TABLE.mapped[status] ?? []).map((raw): [string, TrackingStatus] => [nameKey(raw), status]),
  ),
);
const CANCELLED: ReadonlySet<string> = new Set(STATUS_TABLE.cancelled.map(nameKey));

/** Where a parcel with this carrier status is; null for one we do not map or do not know. */
export const trackingStatusOf = (raw: string): TrackingStatus | null => STATUS_OF.get(nameKey(raw)) ?? null;

/** Whether the carrier will not carry the parcel. */
export const isCancelled = (raw: string): boolean => CANCELLED.has(nameKey(raw));

/** The events read from parcels' histories, and whether every part of them could be read. */
export interface ReadEvents {
  readonly events: readonly ParcelStatusEvent[];
  readonly isWhole: boolean;
}

/** The events of one parcel. A step without a status is a remark of the carrier's, not an event. */
function eventsOfParcel(history: unknown, utcOffset: string): ReadEvents {
  const { data: parcel } = parcelHistory.safeParse(history);
  if (parcel === undefined) return { events: [], isWhole: false };
  const steps = parcel.historique.map((entry) => historyStep.safeParse(entry));
  const events = steps
    .flatMap(({ data }) => (data === undefined || data.Statut.trim() === '' ? [] : [data]))
    .map(({ Statut, Date: local }): ParcelStatusEvent => {
      const rawStatus = Statut.trim();
      const occurredAt = `${local.replace(' ', 'T')}${utcOffset}`;
      const status = trackingStatusOf(rawStatus);
      return {
        trackingNumber: parcel.tracking,
        status,
        rawStatus,
        occurredAt,
        eventKey: `${occurredAt} ${rawStatus}`,
      };
    });
  return { events: markGone(events), isWhole: steps.every(({ success }) => success) };
}

/** Says that a parcel is gone when "cancelled" is its latest word; an earlier one was taken back. */
function markGone(events: readonly ParcelStatusEvent[]): readonly ParcelStatusEvent[] {
  // One offset for all, so the texts sort as the times do.
  const last = events.reduce<ParcelStatusEvent | undefined>(
    (latest, event) => (latest === undefined || event.occurredAt >= latest.occurredAt ? event : latest),
    undefined,
  );
  return events.map((event) => (event === last && isCancelled(event.rawStatus) ? { ...event, isGone: true } : event));
}

/** The events of these parcels, as `getManyTracking` lists them. */
export function eventsOf(parcels: readonly unknown[], utcOffset: string): ReadEvents {
  const read = parcels.map((parcel) => eventsOfParcel(parcel, utcOffset));
  return { events: read.flatMap(({ events }) => events), isWhole: read.every(({ isWhole }) => isWhole) };
}
