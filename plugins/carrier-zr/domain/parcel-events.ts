import { CARRIER_LIMITS, carrierIdSchema, type ParcelStatusEvent, type CarrierTrackingStatus } from '@cod/shared';
import { z } from 'zod';
import { situationStatusOf, trackingStatusOf } from './statuses';

const word = z.string().trim().min(1).max(CARRIER_LIMITS.detailMax);

/** A parcel as a webhook and a search both describe it: its state now, and the last thing noted in it. */
export const parcelSnapshot = z.object({
  trackingNumber: carrierIdSchema,
  state: z.object({ name: word }),
  isReturn: z.boolean().nullish(),
  situation: z.object({ name: word.nullish(), slug: word.nullish() }).nullish(),
  lastStateUpdateAt: z.string().nullish(),
  lastSituationUpdateAt: z.string().nullish(),
});
/** One parcel at one moment. */
export type ParcelSnapshot = z.output<typeof parcelSnapshot>;

/** What a webhook's own time is the time of: only it can date what the snapshot leaves undated. */
export interface HeardAt {
  readonly state?: string;
  readonly situation?: string;
  /** The parcel was turned back, or its way out was restored. */
  readonly turn?: string;
}

const HAS_OFFSET = /(?:Z|[+-]\d{2}:\d{2})$/i;

/** The instant of a carrier's time, UTC when it names no offset; null when it is no time. */
function instantOf(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  const at = new Date(HAS_OFFSET.test(text) ? text : `${text}Z`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

/**
 * When the parcel's direction makes its state news again, and the mark of that in the event's key. The state and its time
 * stay as they were, so a turn back counts from the last thing noted, or it would be older than a failed attempt and
 * lost. A turn undone looks to a poll like the parcel before the turn: only the webhook that says so can tell.
 */
function directionOf(parcel: ParcelSnapshot, stateAt: string, heardAt: HeardAt): { at: string; mark: string } {
  if (parcel.isReturn === true) {
    const situationAt = instantOf(parcel.lastSituationUpdateAt) ?? stateAt;
    return { at: situationAt > stateAt ? situationAt : stateAt, mark: '|return' };
  }
  const restoredAt = parcel.isReturn === false ? instantOf(heardAt.turn) : null;
  return restoredAt === null ? { at: stateAt, mark: '' } : { at: restoredAt, mark: '|restored' };
}

function stateEventOf(parcel: ParcelSnapshot, heardAt: HeardAt): ParcelStatusEvent | null {
  const stateAt = instantOf(parcel.lastStateUpdateAt) ?? instantOf(heardAt.state);
  if (stateAt === null) return null;
  const { at, mark } = directionOf(parcel, stateAt, heardAt);
  const { trackingNumber, state } = parcel;
  return {
    trackingNumber,
    status: trackingStatusOf(state.name, parcel.isReturn === true),
    rawStatus: state.name,
    occurredAt: at,
    eventKey: `state|${at}|${state.name}${mark}`,
  };
}

/** What a situation says of the parcel; null when the parcel has moved to another state since. */
function situationStatusAt(
  parcel: ParcelSnapshot,
  situation: string,
  occurredAt: string,
): CarrierTrackingStatus | null {
  const stateAt = instantOf(parcel.lastStateUpdateAt);
  if (stateAt !== null && occurredAt < stateAt) return null;
  return situationStatusOf(situation, trackingStatusOf(parcel.state.name, parcel.isReturn === true));
}

function situationEventOf(parcel: ParcelSnapshot, heardAt: HeardAt): ParcelStatusEvent | null {
  const { trackingNumber, situation } = parcel;
  const rawStatus = situation?.slug ?? situation?.name ?? null;
  const occurredAt = instantOf(parcel.lastSituationUpdateAt) ?? instantOf(heardAt.situation);
  if (rawStatus === null || occurredAt === null) return null;
  return {
    trackingNumber,
    status: situationStatusAt(parcel, rawStatus, occurredAt),
    rawStatus,
    occurredAt,
    eventKey: `situation|${occurredAt}|${rawStatus}`,
    note: situation?.name ?? rawStatus,
  };
}

/** The events of something the carrier sent, and whether it said where every parcel of it is. */
export interface ReadEvents {
  readonly events: readonly ParcelStatusEvent[];
  readonly isWhole: boolean;
}

/** The events a snapshot shows. A webhook and a poll that see one change give it the same key, so it is applied once. */
export function eventsOfParcel(parcel: ParcelSnapshot, heardAt: HeardAt = {}): ReadEvents {
  const state = stateEventOf(parcel, heardAt);
  const situation = situationEventOf(parcel, heardAt);
  return { events: [state, situation].filter((event) => event !== null), isWhole: state !== null };
}
