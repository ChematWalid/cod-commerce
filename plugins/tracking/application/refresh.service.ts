import type { ParcelStatusEvent, TenantScope } from '@cod/shared';
import type { ParcelEventInput } from '../domain/ports/apply-parcel-event.port';
import type { ActionAnswer, ActionEnd, ActionRule, TrackingActionSignals } from '../domain/ports/parcel-actions.port';
import type { ApplyParcelEventService } from './apply-parcel-event.service';
import type { ParcelEligibility } from './parcel-eligibility';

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

/** Asking the carrier where a parcel is; its events take the same path as its webhooks. */
export class RefreshService implements ActionRule<readonly ParcelStatusEvent[]> {
  constructor(
    private readonly eligibility: ParcelEligibility,
    private readonly events: Pick<ApplyParcelEventService, 'apply'>,
    private readonly signals: Pick<TrackingActionSignals, 'eventsRejected'>,
  ) {}

  check(scope: TenantScope, parcelId: string): Promise<ActionEnd | null> {
    return this.eligibility.check(scope, 'refresh', parcelId);
  }

  async settle(
    scope: TenantScope,
    { parcelId, outcome }: ActionAnswer<readonly ParcelStatusEvent[]>,
  ): Promise<ActionEnd> {
    const heard = outcome.map((event) => inputOf(parcelId, event));
    const dated = heard.filter(({ occurredAt }) => !Number.isNaN(occurredAt.getTime()));
    if (dated.length < heard.length) this.signals.eventsRejected({ parcelId, count: heard.length - dated.length });
    // Oldest first: a stage heard after a newer one is stale and would be missing from the history.
    dated.sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
    for (const event of dated) await this.events.apply(scope, event);
    return { status: 'done' };
  }
}
