import { CARRIER_LIMITS, carrierIdSchema, type ParcelStatusEvent } from '@cod/shared';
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

/** When the state or the situation changed, for a snapshot that does not say it. */
export interface HeardAt {
  readonly state?: string;
  readonly situation?: string;
}

const HAS_OFFSET = /(?:Z|[+-]\d{2}:\d{2})$/i;

/** The instant of a carrier's time, UTC when it names no offset; null when it is no time. */
function instantOf(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  const at = new Date(HAS_OFFSET.test(text) ? text : `${text}Z`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

function stateEventOf(parcel: ParcelSnapshot, heardAt: HeardAt): ParcelStatusEvent | null {
  const occurredAt = instantOf(parcel.lastStateUpdateAt) ?? instantOf(heardAt.state);
  if (occurredAt === null) return null;
  const isReturn = parcel.isReturn === true;
  const { trackingNumber, state } = parcel;
  return {
    trackingNumber,
    status: trackingStatusOf(state.name, isReturn),
    rawStatus: state.name,
    occurredAt,
    // The turn back is news of its own, although the state and its time stay the same.
    eventKey: `state|${occurredAt}|${state.name}${isReturn ? '|return' : ''}`,
  };
}

function situationEventOf(parcel: ParcelSnapshot, heardAt: HeardAt): ParcelStatusEvent | null {
  const { trackingNumber, situation, state } = parcel;
  const rawStatus = situation?.slug ?? situation?.name;
  const occurredAt = instantOf(parcel.lastSituationUpdateAt) ?? instantOf(heardAt.situation);
  if (rawStatus === null || rawStatus === undefined || occurredAt === null) return null;
  return {
    trackingNumber,
    status: situationStatusOf(rawStatus, trackingStatusOf(state.name, parcel.isReturn === true)),
    rawStatus,
    occurredAt,
    eventKey: `situation|${occurredAt}|${rawStatus}`,
    note: situation?.name ?? rawStatus,
  };
}

/**
 * The events a snapshot shows. A webhook and a poll that see one change give it the same key, so it is applied once. No
 * state event means the snapshot could not be dated.
 */
export const eventsOfParcel = (parcel: ParcelSnapshot, heardAt: HeardAt = {}): readonly ParcelStatusEvent[] => {
  const state = stateEventOf(parcel, heardAt);
  const situation = situationEventOf(parcel, heardAt);
  return [state, situation].filter((event) => event !== null);
};
