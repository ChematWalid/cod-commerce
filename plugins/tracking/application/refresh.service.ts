import type { ParcelStatusEvent, TenantScope } from '@cod/shared';
import type { ActionAnswer, ActionEnd, ActionRule, TrackingActionSignals } from '../domain/ports/parcel-actions.port';
import type { ApplyParcelEventService } from './apply-parcel-event.service';
import { carrierInputsOf } from './carrier-event-inputs';
import type { ParcelEligibility } from './parcel-eligibility';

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
    const dated = carrierInputsOf(parcelId, outcome);
    if (dated.length < outcome.length) this.signals.eventsRejected({ parcelId, count: outcome.length - dated.length });
    for (const event of dated) await this.events.apply(scope, event);
    return { status: 'done' };
  }
}
