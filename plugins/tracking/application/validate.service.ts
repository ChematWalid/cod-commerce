import { type TenantScope, TRACKING_ACTION_CODES as A, TRACKING_ERROR_CODES as C } from '@cod/shared';
import type { ActionAnswer, ActionEnd, ActionRule } from '../domain/ports/parcel-actions.port';
import type { ApplyParcelEventService } from './apply-parcel-event.service';
import type { ParcelEligibility } from './parcel-eligibility';

/** Telling the carrier that a waiting parcel is ready to be collected. */
export class ValidateService implements ActionRule<boolean> {
  constructor(
    private readonly eligibility: ParcelEligibility,
    private readonly events: Pick<ApplyParcelEventService, 'apply'>,
  ) {}

  check(scope: TenantScope, parcelId: string): Promise<ActionEnd | null> {
    return this.eligibility.check(scope, 'validate', parcelId);
  }

  /** Dated when it was asked, so a stage the carrier reported meanwhile stays. */
  async settle(scope: TenantScope, { parcelId, outcome, createdAt }: ActionAnswer<boolean>): Promise<ActionEnd> {
    if (!outcome) return { status: 'refused', code: A.VALIDATION_REFUSED };
    const applied = await this.events.apply(scope, {
      parcelId,
      eventKey: `validated:${String(createdAt.getTime())}`,
      occurredAt: createdAt,
      status: 'to-desk',
      rawStatus: null,
      source: 'carrier',
      onlyFrom: 'awaiting-validation',
    });
    return applied === 'inactive' || applied === 'not-found'
      ? { status: 'failed', code: C.NOT_FOUND }
      : { status: 'done' };
  }
}
