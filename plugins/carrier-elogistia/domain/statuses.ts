import { nameKey, type ParcelStatusEvent, CARRIER_TRACKING_STATUSES, type CarrierTrackingStatus } from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';
import { historyStep, parcelHistory } from './answers';

const raws = z.array(z.string().min(1));

/** Every status text the documents name (API-SOURCE.md); only `mapped` ones have an equal of ours. */
export const STATUS_TABLE = z
  .strictObject({
    mapped: z.partialRecord(z.enum(CARRIER_TRACKING_STATUSES), raws),
    cancelled: raws,
    draft: raws,
    partlyAccepted: raws,
    unmapped: raws,
  })
  .parse(statusesData);

// By `nameKey`: the documents do not agree on accents, case and spaces.
const STATUS_OF: ReadonlyMap<string, CarrierTrackingStatus> = new Map(
  CARRIER_TRACKING_STATUSES.flatMap((status) =>
    (STATUS_TABLE.mapped[status] ?? []).map((raw): [string, CarrierTrackingStatus] => [nameKey(raw), status]),
  ),
);
const CANCELLED: ReadonlySet<string> = new Set(STATUS_TABLE.cancelled.map(nameKey));
const PARTLY_ACCEPTED: ReadonlySet<string> = new Set(STATUS_TABLE.partlyAccepted.map(nameKey));
/** What a parcel is called while the seller still has it. */
const WITH_SELLER: ReadonlySet<string> = new Set(
  [...STATUS_TABLE.draft, ...STATUS_TABLE.cancelled, ...(STATUS_TABLE.mapped['to-desk'] ?? [])].map(nameKey),
);

/** Where a parcel with this carrier status is; null for one we do not map or do not know. */
export const trackingStatusOf = (raw: string): CarrierTrackingStatus | null => STATUS_OF.get(nameKey(raw)) ?? null;

/** Whether the carrier calls the parcel cancelled; it stays in the seller's hands only when it never left them. */
export const isCancelled = (raw: string): boolean => CANCELLED.has(nameKey(raw));

export const isPartlyAccepted = (raw: string): boolean => PARTLY_ACCEPTED.has(nameKey(raw));

/** Whether the carrier ever had the parcel: any word we do not know to be from before the pickup says so. */
export const hasLeftSeller = (events: readonly ParcelStatusEvent[]): boolean =>
  events.some(({ rawStatus }) => !WITH_SELLER.has(nameKey(rawStatus)));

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
  const isWhole = steps.every(({ success }) => success);
  // A step we cannot read may be the pickup, so such a history never ends a parcel.
  return { events: isWhole ? markGone(events) : events, isWhole };
}

/**
 * Says that a parcel is gone when "cancelled" is its latest word; an earlier one was taken back. One the carrier has had
 * must still come back, so it is followed on.
 */
function markGone(events: readonly ParcelStatusEvent[]): readonly ParcelStatusEvent[] {
  if (hasLeftSeller(events)) return events;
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
