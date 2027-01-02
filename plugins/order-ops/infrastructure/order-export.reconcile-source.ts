import { type DueJob, JobReconciler, type ReconcileSource } from '@cod/plugin-platform-jobs';
import { CATALOG_IMPORT_JOB_ERROR_CODES, QUEUES, toBusinessId, toStoreId } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { EXPORT_REQUEUE_STALE_MS, EXPORT_RUNNING_STALE_MS } from '../domain/constants';
import { ORDER_OPS_METER, type OrderOpsMeter } from '../domain/ports/order-ops-meter.port';
import { OrderExportJobScan, type DueExportRow } from './order-export-job.scan';
import { OrderExportJobStore } from './order-export-job.store';
import { IMPORTS_EXPORTS, orderExportJobData } from './order-export.queue';

const RUNNING = 'running';
/** The queue's attempts: a `running` row past its stale time counts as having used them all, so it ends failed. */
const ALL_ATTEMPTS = QUEUES[IMPORTS_EXPORTS].attempts;

/** The export's format goes with the job to its count. */
export type DueExportJob = DueJob & Pick<DueExportRow, 'format'>;

function dueJobOf(row: DueExportRow): DueExportJob {
  const running = row.status === RUNNING;
  return {
    queue: IMPORTS_EXPORTS,
    data: orderExportJobData(row),
    attempts: running ? ALL_ATTEMPTS : 0,
    stuckSince: row.updatedAt,
    nextAttemptAt: running ? row.updatedAt : null,
    format: row.format,
  };
}

/** The row a due job came from: its data was built from the row, so its scope is the row's. */
const rowOf = (job: DueJob) => ({
  scope: { businessId: toBusinessId(String(job.data['businessId'])), storeId: toStoreId(String(job.data['storeId'])) },
  id: String(job.data['recordId']),
});

/**
 * The `order-exports` source of the platform's job reconciler (M3, pattern of catalog-import's
 * `ImportJobsReconcileSource`), registered on it at start: a `queued` export untouched for 2 minutes is re-enqueued
 * when BullMQ lost its job; a `running` one untouched for 30 minutes is failed `STALLED`.
 */
@Injectable()
export class OrderExportReconcileSource implements ReconcileSource, OnModuleInit {
  readonly name = 'order-exports';
  readonly queues = [IMPORTS_EXPORTS];

  constructor(
    @Inject(OrderExportJobScan) private readonly scan: Pick<OrderExportJobScan, 'dueJobs'>,
    @Inject(OrderExportJobStore) private readonly jobs: Pick<OrderExportJobStore, 'touch' | 'markFailed'>,
    @Inject(ORDER_OPS_METER) private readonly meter: Pick<OrderOpsMeter, 'exportGivenUp'>,
    @Inject(JobReconciler) private readonly reconciler?: Pick<JobReconciler, 'registerSource'>,
  ) {}

  /** Hands the rows to the platform's job reconciler. */
  onModuleInit(): void {
    this.reconciler?.registerSource(this);
  }

  async findDue(now: Date, limit: number, after?: DueJob): Promise<readonly DueExportJob[]> {
    const rows = await this.scan.dueJobs({
      limit,
      requeueBefore: new Date(now.getTime() - EXPORT_REQUEUE_STALE_MS),
      failBefore: new Date(now.getTime() - EXPORT_RUNNING_STALE_MS),
      after: after === undefined ? undefined : { updatedAt: after.stuckSince, id: rowOf(after).id },
    });
    return rows.map(dueJobOf);
  }

  async markEnqueued(jobs: readonly DueJob[], now: Date): Promise<void> {
    for (const { scope, id } of jobs.map(rowOf)) await this.jobs.touch(scope, id, now);
  }

  async markExhausted(job: DueExportJob, now: Date): Promise<boolean> {
    const { scope, id } = rowOf(job);
    const errorCode = CATALOG_IMPORT_JOB_ERROR_CODES.STALLED;
    if (!(await this.jobs.markFailed(scope, id, { errorCode, at: now }))) return false;
    this.meter.exportGivenUp({ exportId: id, format: job.format }, errorCode);
    return true;
  }
}
