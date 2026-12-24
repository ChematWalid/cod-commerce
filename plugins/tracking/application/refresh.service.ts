import { PARCEL_ACTION_ERROR_CODES, type ParcelStatusEvent, type TenantScope } from '@cod/shared';
import type { TrackedParcels } from '../domain/ports/apply-parcel-event.port';
import type { ActionAnswer, ActionEnd, ActionRule, TrackingActionSignals } from '../domain/ports/parcel-actions.port';
import type { ApplyParcelEventService } from './apply-parcel-event.service';
import { carrierInputsOf, undatedIn } from './carrier-event-inputs';
import type { ParcelEligibility } from './parcel-eligibility';

/** Asking the carrier where a parcel is; its events take the same path as its webhooks. */
export class RefreshService implements ActionRule<readonly ParcelStatusEvent[]> {
  constructor(
    private readonly eligibility: ParcelEligibility,
    private readonly events: Pick<ApplyParcelEventService, 'apply'>,
    private readonly signals: Pick<TrackingActionSignals, 'eventsRejected'>,
    private readonly parcels: Pick<TrackedParcels, 'update'>,
  ) {}

  check(scope: TenantScope, parcelId: string): Promise<ActionEnd | null> {
    return this.eligibility.check(scope, 'refresh', parcelId);
  }

  async settle(
    scope: TenantScope,
    { parcelId, outcome }: ActionAnswer<readonly ParcelStatusEvent[]>,
  ): Promise<ActionEnd> {
    // An adapter may leave parcels out, such as those past its share of one call: they were not read.
    if (outcome.length === 0) return { status: 'failed', code: PARCEL_ACTION_ERROR_CODES.NO_ANSWER };
    const dated = carrierInputsOf(parcelId, outcome);
    const count = undatedIn(outcome);
    if (count > 0) this.signals.eventsRejected({ parcelId, count });
    for (const event of dated) await this.events.apply(scope, event);
    // A carrier that has the parcel after all is asked about it again: this is the member's way to correct "gone".
    if (!outcome.some(({ isGone, isUnknown }) => isGone === true || isUnknown === true)) {
      await this.parcels.update(scope, parcelId, { carrierDeletedAt: null, unknownChecks: 0 });
    }
    return { status: 'done' };
  }
}
