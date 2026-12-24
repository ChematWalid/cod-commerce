import type { ParcelStatusEvent } from '@cod/shared';
import type { ParcelEventInput } from '../domain/ports/apply-parcel-event.port';

/** The same word heard again after another one is a new event, so the moment is part of the key. */
const keyOf = ({ isCurrent, occurredAt, rawStatus, eventKey }: ParcelStatusEvent): string =>
  isCurrent === true ? `current|${occurredAt}|${rawStatus}` : eventKey;

const inputOf = (parcelId: string, event: ParcelStatusEvent): ParcelEventInput => ({
  parcelId,
  eventKey: keyOf(event),
  occurredAt: new Date(event.occurredAt),
  status: event.status,
  rawStatus: event.rawStatus === '' ? null : event.rawStatus,
  source: 'carrier',
  ...(event.isCurrent === undefined ? {} : { isCurrent: event.isCurrent }),
  ...(event.note === undefined ? {} : { note: event.note }),
  ...(event.driverPhone === undefined ? {} : { driverPhone: event.driverPhone }),
});

/** How many of `events` have no readable time and are never applied. */
export const undatedIn = (events: readonly ParcelStatusEvent[]): number =>
  events.filter(({ occurredAt }) => Number.isNaN(Date.parse(occurredAt))).length;

/** An event with no stage, word or remark, such as "no such parcel", changes nothing on the parcel. */
const saysSomething = ({ status, rawStatus, note }: ParcelStatusEvent): boolean =>
  status !== null || rawStatus !== '' || note !== undefined;

/**
 * A parcel's carrier events as they are applied, without those that have no readable time. Oldest first: a stage heard
 * after a newer one is stale and would be missing from the history.
 */
export const carrierInputsOf = (parcelId: string, events: readonly ParcelStatusEvent[]): ParcelEventInput[] =>
  events
    .filter(saysSomething)
    .map((event) => inputOf(parcelId, event))
    .filter(({ occurredAt }) => !Number.isNaN(occurredAt.getTime()))
    .sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
