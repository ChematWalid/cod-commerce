import { TRACKING_STATUSES, type TrackingStatus } from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';

const raws = z.array(z.string().min(1));

/** Every status text the sources list (API-SOURCE.md); `unmapped` ones are known, and have no equal of ours. */
export const STATUS_TABLE = z
  .strictObject({ mapped: z.partialRecord(z.enum(TRACKING_STATUSES), raws), cancelled: raws, unmapped: raws })
  .parse(statusesData);

/** The text without accents, case or outer spaces: the sources do not agree on those. */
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

/** Whether the carrier will not carry the parcel: it was cancelled or deleted there. */
export const isCancelled = (raw: string): boolean => CANCELLED.has(plain(raw));
