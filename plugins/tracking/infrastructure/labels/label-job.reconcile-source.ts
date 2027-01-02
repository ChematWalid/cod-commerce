import type { DueJob, ReconcileSource } from '@cod/plugin-platform-jobs';
import { QUEUES, type TenantScope, toBusinessId, TRACKING_ERROR_CODES } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { trackingSignals } from '../tracking.signals';
import { LABEL_JOB_REQUEUE_MS, LABEL_JOB_STALLED_MS } from '../../domain/constants';
import { DOCUMENTS_QUEUE, labelJobDataOf } from './label-job.queue';
import { LabelJobRepository } from './label-job.repository';
import { LabelJobScan, type StaleLabelJob } from './label-job.scan';

function dueJobOf({ id, businessId, status, updatedAt }: StaleLabelJob): DueJob {
  const running = status === 'running';
  return {
    queue: DOCUMENTS_QUEUE,
    data: labelJobDataOf(businessId, id),
    // A `running` one this old counts as having used every attempt, so it ends failed.
    attempts: running ? QUEUES[DOCUMENTS_QUEUE].attempts : 0,
    stuckSince: updatedAt,
    nextAttemptAt: running ? updatedAt : null,
  };
}

/** The row {@link dueJobOf} made the job from. */
const rowOf = ({ data }: DueJob): { scope: TenantScope; id: string } => ({
  scope: { businessId: toBusinessId(String(data['businessId'])) },
  id: String(data['labelJobId']),
});

/** The label jobs the queue lost, for the platform's reconciler (D105; pattern of order-ops' `order-exports`). */
@Injectable()
export class LabelJobReconcileSource implements ReconcileSource {
  readonly name = 'parcel-labels';
  readonly queues = [DOCUMENTS_QUEUE] as const;

  constructor(
    private readonly scan: LabelJobScan,
    private readonly jobs: LabelJobRepository,
  ) {}

  async findDue(now: Date, limit: number, after?: DueJob): Promise<readonly DueJob[]> {
    const rows = await this.scan.stale({
      queuedBefore: new Date(now.getTime() - LABEL_JOB_REQUEUE_MS),
      runningBefore: new Date(now.getTime() - LABEL_JOB_STALLED_MS),
      limit,
      after: after === undefined ? undefined : { updatedAt: after.stuckSince, id: rowOf(after).id },
    });
    return rows.map(dueJobOf);
  }

  async markEnqueued(jobs: readonly DueJob[], now: Date): Promise<void> {
    for (const { scope, id } of jobs.map(rowOf)) await this.jobs.touch(scope, id, now);
  }

  async markExhausted(job: DueJob): Promise<boolean> {
    const { scope, id } = rowOf(job);
    const failed = { status: 'failed', errorCode: TRACKING_ERROR_CODES.LABELS_FAILED } as const;
    if (!(await this.jobs.move(scope, id, failed))) return false;
    trackingSignals.labelJobGivenUp({ businessId: scope.businessId, jobId: id });
    return true;
  }
}
