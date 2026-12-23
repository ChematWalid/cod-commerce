import { createHmac, timingSafeEqual } from 'node:crypto';
import { CARRIER_LIMITS, carrierIdSchema, type ParcelStatusEvent } from '@cod/shared';
import { z } from 'zod';
import { jsonOf } from './answers';
import { trackingStatusOf } from './statuses';

/** The header that holds the lower-case hex HMAC-SHA-256 of the raw body (API-SOURCE.md, one source). */
export const SIGNATURE_HEADER = 'x-yalidine-signature';
/** The one webhook that moves a parcel; the others are ignored. */
const STATUS_UPDATED = 'parcel_status_updated';
const EVENT_ID_MAX = 100;

const bodySchema = z.object({ type: z.string(), events: z.array(z.unknown()) });
const eventSchema = z.object({
  event_id: z
    .union([z.string().min(1).max(EVENT_ID_MAX), z.number()])
    .transform(String)
    .optional(),
  occurred_at: z.string(),
  data: z.object({
    tracking: carrierIdSchema,
    status: z.string().trim().min(1).max(CARRIER_LIMITS.detailMax),
    reason: z.string().nullish(),
  }),
});

/** The token of the carrier's subscription check, `GET ?subscribe=1&crc_token=…` (API-SOURCE.md), else null. */
export const subscriptionTokenOf = ({ subscribe, crc_token }: Readonly<Record<string, unknown>>): string | null =>
  subscribe === '1' && typeof crc_token === 'string' ? crc_token : null;

/** Whether `signature` is `rawBody`'s under `secret`, compared in constant time. */
export function isSigned(secret: string, rawBody: Uint8Array, signature: string | undefined): boolean {
  const wanted = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'));
  const given = Buffer.from(signature ?? '');
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

const TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:\d{2})?$/;

/** The instant of a carrier's time, which is local (`utcOffset`) when it names no offset; null when it is no time. */
function instantOf(text: string, utcOffset: string): string | null {
  const [, day, time, offset = utcOffset] = TIME.exec(text) ?? [];
  if (day === undefined || time === undefined) return null;
  const at = new Date(`${day}T${time}${offset}`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

function eventOf(raw: unknown, utcOffset: string): ParcelStatusEvent | null {
  const { data: event } = eventSchema.safeParse(raw);
  const occurredAt = event === undefined ? null : instantOf(event.occurred_at, utcOffset);
  if (event === undefined || occurredAt === null) return null;
  const { tracking: trackingNumber, status: rawStatus, reason } = event.data;
  const note = reason?.trim().slice(0, CARRIER_LIMITS.detailMax) ?? '';
  return {
    trackingNumber,
    status: trackingStatusOf(rawStatus),
    rawStatus,
    occurredAt,
    eventKey: event.event_id ?? `${occurredAt}|${rawStatus}`,
    ...(note === '' ? {} : { note }),
  };
}

/** The parcel events of a webhook, and whether a part of it could not be read. */
export function eventsOf(
  rawBody: Uint8Array,
  utcOffset: string,
): { readonly events: readonly ParcelStatusEvent[]; readonly isWhole: boolean } {
  const { data: body } = bodySchema.safeParse(jsonOf(rawBody));
  if (body === undefined) return { events: [], isWhole: false };
  if (body.type !== STATUS_UPDATED) return { events: [], isWhole: true };
  const events = body.events.map((raw) => eventOf(raw, utcOffset)).filter((event) => event !== null);
  return { events, isWhole: events.length === body.events.length };
}

/** The carrier's id of a webhook that brings one event; null for any other, which is known by its whole body. */
export function singleEventIdOf(rawBody: Uint8Array): string | null {
  const { data: body } = bodySchema.safeParse(jsonOf(rawBody));
  if (body?.events.length !== 1) return null;
  return eventSchema.safeParse(body.events[0]).data?.event_id ?? null;
}
