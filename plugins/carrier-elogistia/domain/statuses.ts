import { type ParcelStatusEvent, TRACKING_STATUSES, type TrackingStatus } from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';
import { historyStep, type ParcelHistory } from './answers';

const raws = z.array(z.string().min(1));

/** Every status text the documents name (API-SOURCE.md); `unmapped` ones are known, and have no equal of ours. */
export const STATUS_TABLE = z
  .strictObject({ mapped: z.partialRecord(z.enum(TRACKING_STATUSES), raws), cancelled: raws, unmapped: raws })
  .parse(statusesData);

/** The text without accents, case or outer spaces: the documents do not agree on those. */
const plain = (raw: string): string =>
  raw
    .normalize('NFD')
    .replaceAll(/\p{Mn}/gu, '')
    .trim()
    .toLowerCase();

const STATUS_OF: ReadonlyMap<string, TrackingStatus> = new Map(
  TRACKING_STATUSES.flatMap((status) =>
    (STATUS_TABLE.mapped[status] ?? []).map((raw): [string, TrackingStatus] => [plain(raw), status]),
  ),
);
const CANCELLED: ReadonlySet<string> = new Set(STATUS_TABLE.cancelled.map(plain));

/** Where a parcel with this carrier status is; null for one we do not map or do not know. */
export const trackingStatusOf = (raw: string): TrackingStatus | null => STATUS_OF.get(plain(raw)) ?? null;

/** Whether the carrier will not carry the parcel. */
export const isCancelled = (raw: string): boolean => CANCELLED.has(plain(raw));

/** The events read from parcels' histories, and whether every step could be read. */
export interface ReadEvents {
  readonly events: readonly ParcelStatusEvent[];
  readonly isWhole: boolean;
}

/** The events of these parcels. A step without a status is a remark of the carrier's, not an event. */
export function eventsOf(parcels: readonly ParcelHistory[], utcOffset: string): ReadEvents {
  const events: ParcelStatusEvent[] = [];
  let isWhole = true;
  for (const { tracking, historique } of parcels) {
    for (const entry of historique) {
      const step = historyStep.safeParse(entry);
      if (!step.success) {
        isWhole = false;
        continue;
      }
      const rawStatus = step.data.Statut.trim();
      if (rawStatus === '') continue;
      const occurredAt = `${step.data.Date.replace(' ', 'T')}${utcOffset}`;
      events.push({
        trackingNumber: tracking,
        status: trackingStatusOf(rawStatus),
        rawStatus,
        occurredAt,
        eventKey: `${occurredAt} ${rawStatus}`,
        ...(isCancelled(rawStatus) ? { isGone: true } : {}),
      });
    }
  }
  return { events, isWhole };
}
