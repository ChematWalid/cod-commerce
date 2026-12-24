import { createHash } from 'node:crypto';
import { CARRIER_LIMITS, type ParcelStatusEvent } from '@cod/shared';
import { z } from 'zod';
import { statusWord } from './answers';
import { ANSWER_LIMITS } from './constants';
import { isCancelled, trackingStatusOf } from './statuses';
import { lineOf } from './text';

const HASH_LENGTH = 12;
const PHONE = /^\+?\d{8,19}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}(?::\d{2})?$/;

const entrySchema = z.object({
  status: statusWord,
  driver_phone: z.string().trim().regex(PHONE).optional().catch(undefined),
  activity: z.unknown().optional(),
});
// The driver's name is in the row too, and is never read.
const remarkSchema = z.object({
  reason: z.string().nullish(),
  details: z.string().nullish(),
  date: z.string().regex(DAY),
  time: z.string().regex(TIME),
});

/** What the times of an answer need. */
export interface StatusClock {
  /** The moment before the request was sent, ISO 8601: the status held at least then. */
  readonly askedAt: string;
  /** The offset of the times in the answer. */
  readonly utcOffset: string;
}

/** One remark as a note, or null when it is empty or has no readable time. */
function noteOf(raw: unknown, trackingNumber: string, utcOffset: string): ParcelStatusEvent | null {
  const { data: remark } = remarkSchema.safeParse(raw);
  if (remark === undefined) return null;
  const { date, time, reason, details } = remark;
  const at = new Date(`${date}T${time}${utcOffset}`);
  const parts = [reason, details].map((part) => part?.trim() ?? '').filter((part) => part !== '');
  const note = lineOf(parts.join(': '), CARRIER_LIMITS.detailMax);
  if (Number.isNaN(at.getTime()) || note === '') return null;
  const hash = createHash('sha256').update(note).digest('hex').slice(0, HASH_LENGTH);
  return {
    trackingNumber,
    status: null,
    // A remark is no word for a stage.
    rawStatus: '',
    occurredAt: at.toISOString(),
    eventKey: `note|${date} ${time}|${hash}`,
    note,
  };
}

/**
 * What `get/orders/status` says of one parcel: its present status, then its latest remarks, oldest first. The carrier
 * does not say since when the status holds, so that is `askedAt`. Empty when the entry cannot be read.
 */
export function eventsOf(
  trackingNumber: string,
  raw: unknown,
  { askedAt, utcOffset }: StatusClock,
): ParcelStatusEvent[] {
  const { data: entry } = entrySchema.safeParse(raw);
  if (entry === undefined) return [];
  const { status: rawStatus, driver_phone: driverPhone, activity } = entry;
  const remarks: unknown[] = Array.isArray(activity) ? activity.slice(0, ANSWER_LIMITS.remarksSeen) : [];
  const notes = remarks
    .map((remark) => noteOf(remark, trackingNumber, utcOffset))
    .filter((note) => note !== null)
    .sort((left, right) => Date.parse(left.occurredAt) - Date.parse(right.occurredAt));
  const present: ParcelStatusEvent = {
    trackingNumber,
    status: trackingStatusOf(rawStatus),
    rawStatus,
    occurredAt: askedAt,
    eventKey: `current|${askedAt}`,
    isCurrent: true,
    ...(driverPhone === undefined ? {} : { driverPhone }),
    ...(isCancelled(rawStatus) ? { isGone: true as const } : {}),
  };
  return [present, ...notes.slice(-ANSWER_LIMITS.remarks)];
}
