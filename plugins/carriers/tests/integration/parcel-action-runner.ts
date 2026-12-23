import type { ParcelActionKind } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { RunParcelActionService } from '../../application/run-parcel-action.service';
import type { dispatchKit } from './dispatch-kit';

/** A parcel's actions and their jobs, run by hand; tracking's tests (P5.S2) use it with their own handlers. */
export function parcelActionRunner(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const actionsOf = (parcelId: string) =>
    kit.api().sql('SELECT * FROM parcel_action WHERE "parcelId" = $1 ORDER BY id', [parcelId]);
  const actionOf = async (parcelId: string): Promise<Record<string, unknown>> =>
    (await actionsOf(parcelId)).at(-1) ?? {};

  /** One run of the job of the parcel's newest action. */
  const run = async (parcelId: string, business: BusinessFixture = suite.fixtures.a): Promise<void> => {
    const { groupId, kind } = (await actionOf(parcelId)) as { groupId: string; kind: ParcelActionKind };
    const { businessId } = business;
    const job = { jobId: `pac-${groupId}`, businessId, groupId, kind };
    await suite.app.get(RunParcelActionService).run(await kit.api().scopeOf(business), job);
  };

  /** An hour goes by: leases run out and the reconciler looks at the parcel's actions. */
  const expire = (parcelId: string) =>
    kit.api().sql(
      `UPDATE parcel_action SET "claimedUntil" = "claimedUntil" - interval '1 hour',
           "nextAttemptAt" = "nextAttemptAt" - interval '1 hour', "createdAt" = "createdAt" - interval '1 hour'
         WHERE "parcelId" = $1`,
      [parcelId],
    );

  return { actionsOf, actionOf, run, expire };
}
