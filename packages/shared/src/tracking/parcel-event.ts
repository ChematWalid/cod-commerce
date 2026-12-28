import type { TrackingStatus } from '../statuses/tracking-statuses';

/** How a parcel ends. */
export const PARCEL_ENDS = ['delivered', 'returned', 'lost'] as const satisfies readonly TrackingStatus[];
export type ParcelEnd = (typeof PARCEL_ENDS)[number];

export const PARCEL_ON_THE_WAY = 'on_the_way';
/** What a parcel whose recorded end was wrong really did. */
export const CORRECTED_PARCEL_ENDS = [PARCEL_ON_THE_WAY, ...PARCEL_ENDS] as const;
export type CorrectedParcelEnd = (typeof CORRECTED_PARCEL_ENDS)[number];

/** The stages a parcel never leaves. */
export const TERMINAL_TRACKING_STATUSES: readonly TrackingStatus[] = PARCEL_ENDS;
export const isParcelEnd = (status: TrackingStatus): status is ParcelEnd => TERMINAL_TRACKING_STATUSES.includes(status);

/** Who reported a parcel change. */
export const PARCEL_EVENT_SOURCES = ['carrier', 'staff'] as const;
export type ParcelEventSource = (typeof PARCEL_EVENT_SOURCES)[number];

/** What applying one parcel event did. */
export type ParcelEventOutcome =
  | 'applied'
  | 'corrected'
  | 'note-only'
  | 'unchanged'
  | 'raw-only'
  | 'busy'
  /** A member's move of a parcel whose carrier reports it. */
  | 'not-manual'
  | 'order-delivered'
  | 'order-not-shipped'
  | 'before-dispatch'
  | 'duplicate'
  | 'stale'
  | 'after-terminal'
  | 'inactive'
  | 'not-found';

/** The verdict on one event against where the parcel is now. */
export interface ParcelEventJudgement {
  readonly outcome: Extract<ParcelEventOutcome, 'applied' | 'unchanged' | 'raw-only' | 'stale' | 'after-terminal'>;
  readonly status: TrackingStatus;
  /** The event's time, never later than `now`; what the parcel's `lastEventAt` becomes when it moves. */
  readonly at: Date;
}

/**
 * Whether an event moves a parcel (ADR 0016). Time orders the unfinished stages, which may go back (a failed attempt
 * returns to the desk); a final stage applies however old, so a late "delivered" is never lost.
 */
export function judgeParcelEvent(
  current: { readonly status: TrackingStatus; readonly lastEventAt: Date },
  event: { readonly status: TrackingStatus | null; readonly occurredAt: Date },
  now: Date,
): ParcelEventJudgement {
  const at = event.occurredAt > now ? now : event.occurredAt;
  const keep = (outcome: ParcelEventJudgement['outcome']) => ({ outcome, status: current.status, at });
  if (TERMINAL_TRACKING_STATUSES.includes(current.status)) return keep('after-terminal');
  if (event.status !== null && TERMINAL_TRACKING_STATUSES.includes(event.status)) {
    return { outcome: 'applied', status: event.status, at: at < current.lastEventAt ? current.lastEventAt : at };
  }
  if (event.status === null) return keep('raw-only');
  if (at < current.lastEventAt) return keep('stale');
  if (event.status === current.status) return keep('unchanged');
  return { outcome: 'applied', status: event.status, at };
}
