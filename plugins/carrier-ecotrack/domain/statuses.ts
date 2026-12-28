import { nameKey, CARRIER_TRACKING_STATUSES, type CarrierTrackingStatus } from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';

const raws = z.array(z.string().min(1));

/** Every status word the docs list (API-SOURCE.md); `waiting` ones are known, and have no equal of ours (D5505). */
export const STATUS_TABLE = z
  .strictObject({ mapped: z.partialRecord(z.enum(CARRIER_TRACKING_STATUSES), raws), cancelled: raws, waiting: raws })
  .parse(statusesData);

// The docs spell one word `paye_et_archive` and `payé_et_archivé`, so words are compared without accents or separators.
const STATUS_OF: ReadonlyMap<string, CarrierTrackingStatus> = new Map(
  CARRIER_TRACKING_STATUSES.flatMap((status) =>
    (STATUS_TABLE.mapped[status] ?? []).map((raw): [string, CarrierTrackingStatus] => [nameKey(raw), status]),
  ),
);
const CANCELLED: ReadonlySet<string> = new Set(STATUS_TABLE.cancelled.map(nameKey));

/** Where a parcel with this carrier status is; null for one we do not map or do not know. */
export const trackingStatusOf = (raw: string): CarrierTrackingStatus | null => STATUS_OF.get(nameKey(raw)) ?? null;

/** Whether the carrier will not carry the parcel: it was cancelled there. */
export const isCancelled = (raw: string): boolean => CANCELLED.has(nameKey(raw));

const WAITING: ReadonlySet<string> = new Set(STATUS_TABLE.waiting.map(nameKey));

/** Whether the parcel was made and may still have to be validated. */
export const isWaiting = (raw: string): boolean => WAITING.has(nameKey(raw));
