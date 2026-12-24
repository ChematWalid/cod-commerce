import { createHmac, timingSafeEqual } from 'node:crypto';
import { carrierJsonOf, type ParcelStatusEvent } from '@cod/shared';
import { z } from 'zod';
import { WEBHOOK_TOLERANCE_SECONDS } from './constants';
import { eventsOfParcel, type HeardAt, parcelSnapshot } from './parcel-events';

const SECOND_MS = 1_000;
const SECRET_PREFIX = 'whsec_';
const SIGNATURE_PREFIX = 'v1,';

type Headers = Readonly<Record<string, string>>;

/** The sender's id of a webhook, the same for every delivery of it. */
export const webhookIdOf = (headers: Headers): string | null => headers['svix-id'] ?? null;

const isRecent = (timestamp: string, nowMs: number): boolean =>
  /^\d+$/.test(timestamp) && Math.abs(nowMs / SECOND_MS - Number(timestamp)) <= WEBHOOK_TOLERANCE_SECONDS;

/** Whether one of the request's Svix signatures is `rawBody`'s under `secret` and recent, compared in constant time. */
export function isSigned(
  secret: string,
  { headers, rawBody }: { readonly headers: Headers; readonly rawBody: Uint8Array },
  nowMs: number,
): boolean {
  const { 'svix-id': id, 'svix-timestamp': timestamp = '', 'svix-signature': signatures = '' } = headers;
  const key = Buffer.from(secret.replace(SECRET_PREFIX, ''), 'base64');
  // An empty key would make a signature anyone can compute.
  if (id === undefined || key.length === 0 || !isRecent(timestamp, nowMs)) return false;
  const wanted = createHmac('sha256', key).update(`${id}.${timestamp}.`).update(rawBody).digest();
  return signatures
    .split(' ')
    .filter((entry) => entry.startsWith(SIGNATURE_PREFIX))
    .map((entry) => Buffer.from(entry.slice(SIGNATURE_PREFIX.length), 'base64'))
    .some((given) => given.length === wanted.length && timingSafeEqual(given, wanted));
}

const bodySchema = z.object({ eventType: z.string(), occurredAt: z.string(), data: z.unknown() });

/** What the time of each kind of webhook is the time of; other kinds are ignored. */
const HEARD_AT: ReadonlyMap<string, (occurredAt: string) => HeardAt> = new Map([
  ['parcel.state.updated', (state: string): HeardAt => ({ state })],
  ['parcel.isReturn.updated', (state: string): HeardAt => ({ state })],
  ['parcel.state.situation.created', (situation: string): HeardAt => ({ situation })],
]);

/** The parcel events of a webhook, and whether it could be read. */
export function eventsOf(rawBody: Uint8Array): {
  readonly events: readonly ParcelStatusEvent[];
  readonly isWhole: boolean;
} {
  const { data: body } = bodySchema.safeParse(carrierJsonOf(rawBody));
  if (body === undefined) return { events: [], isWhole: false };
  const heardAt = HEARD_AT.get(body.eventType);
  if (heardAt === undefined) return { events: [], isWhole: true };
  const { data: parcel } = parcelSnapshot.safeParse(body.data);
  const events = parcel === undefined ? [] : eventsOfParcel(parcel, heardAt(body.occurredAt));
  return { events, isWhole: events.length > 0 };
}
