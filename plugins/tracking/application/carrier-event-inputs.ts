import type { ParcelStatusEvent } from '@cod/shared';
import type { ParcelEventInput } from '../domain/ports/apply-parcel-event.port';

const inputOf = (parcelId: string, event: ParcelStatusEvent): ParcelEventInput => ({
  parcelId,
  eventKey: event.eventKey,
  occurredAt: new Date(event.occurredAt),
  status: event.status,
  rawStatus: event.rawStatus,
  source: 'carrier',
  ...(event.note === undefined ? {} : { note: event.note }),
  ...(event.driverPhone === undefined ? {} : { driverPhone: event.driverPhone }),
});

/**
 * A parcel's carrier events as they are applied, without those that have no readable time. Oldest first: a stage heard
 * after a newer one is stale and would be missing from the history.
 */
export const carrierInputsOf = (parcelId: string, events: readonly ParcelStatusEvent[]): ParcelEventInput[] =>
  events
    .map((event) => inputOf(parcelId, event))
    .filter(({ occurredAt }) => !Number.isNaN(occurredAt.getTime()))
    .sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
