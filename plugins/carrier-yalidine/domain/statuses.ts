import {
  CARRIER_LIMITS,
  type ParcelStatusEvent,
  CARRIER_TRACKING_STATUSES,
  type CarrierTrackingStatus,
} from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';

const raws = z.array(z.string().min(1));

/** Every status text the sources list (API-SOURCE.md); `unmapped` ones are known, and have no equal of ours. */
export const STATUS_TABLE = z
  .strictObject({ mapped: z.partialRecord(z.enum(CARRIER_TRACKING_STATUSES), raws), cancelled: raws, unmapped: raws })
  .parse(statusesData);

/** The text without accents, case or outer spaces: the sources do not agree on those. */
const plain = (raw: string): string =>
  raw
    .normalize('NFD')
    .replaceAll(/\p{Mn}/gu, '')
    .trim()
    .toLowerCase();

const STATUS_OF: ReadonlyMap<string, CarrierTrackingStatus> = new Map(
  CARRIER_TRACKING_STATUSES.flatMap((status) =>
    (STATUS_TABLE.mapped[status] ?? []).map((raw): [string, CarrierTrackingStatus] => [plain(raw), status]),
  ),
);
const CANCELLED: ReadonlySet<string> = new Set(STATUS_TABLE.cancelled.map(plain));

/** Where a parcel with this carrier status is; null for one we do not map or do not know. */
export const trackingStatusOf = (raw: string): CarrierTrackingStatus | null => STATUS_OF.get(plain(raw)) ?? null;

/** Whether the carrier will not carry the parcel: it was cancelled or deleted there. */
export const isCancelled = (raw: string): boolean => CANCELLED.has(plain(raw));

/** Where the carrier's list says a parcel is. It does not say since when, so that is `askedAt`. */
export const presentEventOf = (
  { tracking, last_status: lastStatus }: { readonly tracking: string; readonly last_status: string },
  askedAt: string,
): ParcelStatusEvent => ({
  trackingNumber: tracking,
  status: trackingStatusOf(lastStatus),
  rawStatus: lastStatus.trim().slice(0, CARRIER_LIMITS.detailMax),
  occurredAt: askedAt,
  eventKey: `current|${askedAt}`,
  isCurrent: true,
  ...(isCancelled(lastStatus) ? { isGone: true as const } : {}),
});
