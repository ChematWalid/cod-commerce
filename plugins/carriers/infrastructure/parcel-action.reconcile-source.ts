import { type DueJob, RECONCILE_SLA_MS, type ReconcileSource } from '@cod/plugin-platform-jobs';
import { QUEUES, toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { parcelActionJobOf } from '../application/parcel-actions.service';
import { RunParcelActionService } from '../application/run-parcel-action.service';
import { DISPATCH_STALE_MS } from '../domain/constants';
import type { ParcelActionJob } from '../domain/ports/parcel-action.port';
import { DISPATCH_QUEUE } from './dispatch.queue';
import { eachOf } from './dispatch.reconcile-source';
import { ParcelActionRepository } from './parcel-action.repository';
import { ParcelActionScan, type StaleActions } from './parcel-action.scan';
import { CarrierWorkerScopes } from './worker-scopes';

const dueJobOf = ({ businessId, attempts, createdAt, nextAttemptAt, ...group }: StaleActions): DueJob => ({
  queue: DISPATCH_QUEUE,
  data: { ...parcelActionJobOf(businessId, group) },
  attempts,
  stuckSince: createdAt,
  nextAttemptAt,
});

/** The payload {@link dueJobOf} made. */
const jobOf = ({ data }: DueJob): ParcelActionJob => data as unknown as ParcelActionJob;

/** The parcel actions whose job was lost, one entry per job, for the platform's reconciler (D105, B2). */
@Injectable()
export class ParcelActionReconcileSource implements ReconcileSource {
  readonly name = 'parcel-actions';

  constructor(
    private readonly scan: ParcelActionScan,
    private readonly scopes: CarrierWorkerScopes,
    private readonly actions: ParcelActionRepository,
    private readonly runner: RunParcelActionService,
  ) {}

  async findDue(now: Date, limit: number, after?: DueJob): Promise<readonly DueJob[]> {
    const rows = await this.scan.stale({
      before: new Date(now.getTime() - DISPATCH_STALE_MS),
      limit,
      after: after === undefined ? undefined : { createdAt: after.stuckSince, groupId: jobOf(after).groupId },
    });
    return rows.map(dueJobOf);
  }

  /** Leaves the new job the queue's own time to run before these actions are looked at again. */
  async markEnqueued(jobs: readonly DueJob[], now: Date): Promise<void> {
    const to = new Date(now.getTime() + RECONCILE_SLA_MS[QUEUES[DISPATCH_QUEUE].pool]);
    await eachOf(jobs, async (due) => {
      const { businessId, groupId } = jobOf(due);
      const scope = await this.scopes.of(toBusinessId(businessId));
      await this.actions.postpone(scope, groupId, { from: due.nextAttemptAt ?? null, to });
    });
  }

  /** A run that finds its attempts used up ends the actions, without a call. */
  async markExhausted(jobs: readonly DueJob[]): Promise<void> {
    await eachOf(jobs, async (due) => {
      const job = jobOf(due);
      await this.runner.run(await this.scopes.of(toBusinessId(job.businessId)), job);
    });
  }
}
