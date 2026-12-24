import { type DueJob, RECONCILE_SLA_MS, type ReconcileSource } from '@cod/plugin-platform-jobs';
import { QUEUES, toBusinessId } from '@cod/shared';
import type { RunDispatchService } from '../application/run-dispatch.service';
import { DISPATCH_STALE_MS } from '../domain/constants';
import { DISPATCH_QUEUE, dispatchJobOf } from './dispatch.queue';
import type { DispatchScan, StaleParcel } from './dispatch.scan';
import type { ParcelRepository } from './parcel.repository';
import type { CarrierWorkerScopes } from './worker-scopes';

const dueJobOf = ({ id, businessId, attempts, accepted, stateAt, nextAttemptAt }: StaleParcel): DueJob => ({
  queue: DISPATCH_QUEUE,
  data: { ...dispatchJobOf(businessId, id) },
  // One the carrier accepted is never given up on: what is left is ours to do.
  attempts: accepted ? 0 : attempts,
  stuckSince: stateAt,
  nextAttemptAt,
});

const parcelIdOf = ({ data }: DueJob): string => String(data['parcelId']);

/** Runs `work` on every job, one failing or not, then throws the first failure: one bad parcel must not stop the rest. */
export async function eachOf(jobs: readonly DueJob[], work: (job: DueJob) => Promise<void>): Promise<void> {
  const failures: unknown[] = [];
  for (const job of jobs) await work(job).catch((error: unknown) => failures.push(error));
  if (failures.length > 0) throw failures[0];
}

/**
 * The parcels whose job was lost, for the platform's reconciler (D105, B2). A held parcel and one waiting for its next
 * attempt both say until when in `nextAttemptAt`, so a live continuation, whose job id the reconciler does not know, is
 * left alone.
 */
export class DispatchReconcileSource implements ReconcileSource {
  readonly name = 'dispatch-parcels';

  constructor(
    private readonly scan: Pick<DispatchScan, 'stale'>,
    private readonly scopes: Pick<CarrierWorkerScopes, 'of'>,
    private readonly parcels: Pick<ParcelRepository, 'postpone'>,
    private readonly runner: Pick<RunDispatchService, 'exhaust'>,
  ) {}

  async findDue(now: Date, limit: number, after?: DueJob): Promise<readonly DueJob[]> {
    const rows = await this.scan.stale({
      before: new Date(now.getTime() - DISPATCH_STALE_MS),
      limit,
      after: after === undefined ? undefined : { stateAt: after.stuckSince, id: parcelIdOf(after) },
    });
    return rows.map(dueJobOf);
  }

  /** Leaves the new job the queue's own time to run before this parcel is looked at again. */
  async markEnqueued(jobs: readonly DueJob[], now: Date): Promise<void> {
    const nextAttemptAt = new Date(now.getTime() + RECONCILE_SLA_MS[QUEUES[DISPATCH_QUEUE].pool]);
    await eachOf(jobs, async (job) => {
      await this.parcels.postpone(await this.scopeOf(job), parcelIdOf(job), {
        from: job.nextAttemptAt ?? null,
        to: nextAttemptAt,
      });
    });
  }

  async markExhausted(jobs: readonly DueJob[]): Promise<void> {
    await eachOf(jobs, async (job) => {
      await this.runner.exhaust(await this.scopeOf(job), parcelIdOf(job));
    });
  }

  private scopeOf({ data }: DueJob): ReturnType<CarrierWorkerScopes['of']> {
    return this.scopes.of(toBusinessId(String(data['businessId'])));
  }
}
