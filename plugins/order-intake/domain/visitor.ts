import { type Attribution, DomainError, liveBeaconBodySchema, visitorTrackBodySchema } from '@cod/shared';
import { ORDER_INTAKE_ERROR_CODES } from './constants';
import { boundedAttribution, boundedPath, boundedReferrer } from './visitor-bounds';
import type { IntakeScope } from './intake';
import { VISITOR_EVENT_RETAIN_DAYS } from './visitor-constants';

/*
 * Visitor tracking (D3417, D3423): a page view (`track`) or a still-here signal (`beacon`) of one device on a store.
 * Both mark the device live in the store's sorted set and join the beacon stream, which the flush drains into the
 * partitioned `visitor_event` and the per-device `visitor_session`. Nothing here prices, accepts or limits an order.
 */

/** What a visit reports: a page view, or that the device is still on the page. */
export const VISITOR_KINDS = ['track', 'beacon'] as const;

/** One of the {@link VISITOR_KINDS}. */
export type VisitorKind = (typeof VISITOR_KINDS)[number];

/** One visit of a device, in the signed store, at the instant the api received it. */
export interface VisitorHit {
  readonly kind: VisitorKind;
  readonly businessId: string;
  readonly storeId: string;
  readonly deviceId: string;
  readonly path: string;
  readonly referrer: string | null;
  /** The session's landing attribution (D3420); a page view only, `null` when it carried none. */
  readonly attribution: Attribution | null;
  readonly occurredAt: Date;
}

/** A hit as the stream returned it: its entry id, and the hit, or `null` when the entry cannot be read back. */
export interface BufferedVisit {
  readonly streamId: string;
  readonly hit: VisitorHit | null;
}

/** One device's activity in one flush batch, as `visitor_session` keeps it. */
export interface VisitorSessionUpdate {
  readonly businessId: string;
  readonly storeId: string;
  readonly deviceId: string;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
  /** The path of the batch's first visit, kept only when the device is new. */
  readonly landingPath: string;
  readonly referrer: string | null;
  readonly attribution: Attribution | null;
}

/** A track or beacon body the shared contract refuses; answers `400` with only the code. */
export class VisitorBodyInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.VISITOR_BODY_INVALID;
  constructor() {
    super('The visitor body is invalid');
  }
}

const MS_PER_DAY = 86_400_000;

const hasValue = (attribution: Attribution | undefined): attribution is Attribution =>
  attribution !== undefined && Object.values(attribution).some((value: unknown) => value !== undefined);

/**
 * A device id in its one stored form, lower case: the contract accepts either case and Postgres `uuid` compares
 * without case, so two variants of one id would be two live members and one session row twice in a flush statement.
 */
export const deviceIdOf = (deviceId: string): string => deviceId.toLowerCase();

/**
 * The hit of a track or beacon body in the signed store (D3401: a body store or business is stripped, never read), its
 * path, referrer and attribution bounded in bytes (#355).
 *
 * @throws {@link VisitorBodyInvalidError} when the shared contract refuses the body
 */
export function visitorHitOf(kind: VisitorKind, scope: IntakeScope, raw: unknown, at: Date): VisitorHit {
  const base = { kind, businessId: scope.businessId, storeId: scope.storeId, occurredAt: at };
  if (kind === 'beacon') {
    const parsed = liveBeaconBodySchema.safeParse(raw);
    if (!parsed.success) throw new VisitorBodyInvalidError();
    return {
      ...base,
      deviceId: deviceIdOf(parsed.data.deviceId),
      path: boundedPath(parsed.data.path),
      referrer: null,
      attribution: null,
    };
  }
  const parsed = visitorTrackBodySchema.safeParse(raw);
  if (!parsed.success) throw new VisitorBodyInvalidError();
  const { deviceId, path, referrer, attribution } = parsed.data;
  return {
    ...base,
    deviceId: deviceIdOf(deviceId),
    path: boundedPath(path),
    referrer: boundedReferrer(referrer ?? null),
    attribution: boundedAttribution(hasValue(attribution) ? attribution : null),
  };
}

/**
 * Whether a buffered hit still has a `visitor_event` partition: one older than the retention was dropped with its
 * partition, and inserting it would fail the whole batch forever; such an entry is deleted unwritten.
 */
export function isWithinVisitorRetention(hit: VisitorHit, now: Date): boolean {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return hit.occurredAt.getTime() >= today - VISITOR_EVENT_RETAIN_DAYS * MS_PER_DAY;
}

const sessionKeyOf = (hit: VisitorHit): string => `${hit.businessId}:${hit.storeId}:${hit.deviceId}`;

/** A total order on keys and stream ids, the same in every run, so concurrent writers lock rows in one order. */
export const compareKeys = (left: string, right: string): number => {
  if (left === right) return 0;
  return left < right ? -1 : 1;
};

function merged(session: VisitorSessionUpdate, hit: VisitorHit): VisitorSessionUpdate {
  const earlier = hit.occurredAt < session.firstSeenAt;
  return {
    ...session,
    firstSeenAt: earlier ? hit.occurredAt : session.firstSeenAt,
    lastSeenAt: hit.occurredAt > session.lastSeenAt ? hit.occurredAt : session.lastSeenAt,
    landingPath: earlier ? hit.path : session.landingPath,
    referrer: session.referrer ?? hit.referrer,
    attribution: session.attribution ?? hit.attribution,
  };
}

/**
 * One session update per business, store and device of `hits`: first and last seen, the first path, and the first
 * referrer and attribution any hit carried. One update per row, so one upsert statement never touches a row twice, and
 * ordered by that key, so two overlapping flushes take their row locks in the same order (D3482).
 */
export function visitorSessionsOf(hits: readonly VisitorHit[]): VisitorSessionUpdate[] {
  const sessions = new Map<string, VisitorSessionUpdate>();
  for (const hit of hits) {
    const key = sessionKeyOf(hit);
    const known = sessions.get(key);
    sessions.set(
      key,
      known === undefined
        ? {
            businessId: hit.businessId,
            storeId: hit.storeId,
            deviceId: hit.deviceId,
            firstSeenAt: hit.occurredAt,
            lastSeenAt: hit.occurredAt,
            landingPath: hit.path,
            referrer: hit.referrer,
            attribution: hit.attribution,
          }
        : merged(known, hit),
    );
  }
  return [...sessions.entries()].sort(([left], [right]) => compareKeys(left, right)).map(([, session]) => session);
}
