import { CATALOG_IMPORT_JOB_ERROR_CODES, type ExportJobStatus, ORDER_EXPORT_MAX_ROWS } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { OrderExportTooManyRowsError } from '../domain/errors';
import { type OrderExportJobRequest, withoutIdleCollect } from '../domain/order-export';
import type {
  OrderExportActivityPort,
  OrderExportFilesPort,
  OrderExportJob,
  OrderExportJobsPort,
  OrderExportReadsPort,
  OrderExportUnitOfWork,
} from '../domain/ports/order-export.port';
import type { OrderOpsMeter } from '../domain/ports/order-ops-meter.port';
import { readExportCells } from './order-export-cells';
import { settled } from './order-export-signals';

/** What {@link RunOrderExportService} runs through. */
export interface RunOrderExportDeps<C> {
  readonly reads: OrderExportReadsPort<C>;
  readonly files: OrderExportFilesPort<C>;
  readonly jobs: OrderExportJobsPort<C>;
  readonly units: OrderExportUnitOfWork<C>;
  readonly activity: OrderExportActivityPort<C>;
  readonly meter: OrderOpsMeter;
  readonly now?: () => Date;
}

/** Rows a worker may still run: queued, and a run a retry picks up again. */
const RUNNABLE: readonly ExportJobStatus[] = ['queued', 'running'];

/**
 * The `order-export` handler of the `imports-exports` queue (D4207, D4209): runs a queued export row of `ctx`'s store,
 * reads every order its stored query finds, writes the file to its key (a rerun overwrites it, harmless), then ends
 * the row `done` with its activity row in one transaction. A query that now finds more than
 * {@link ORDER_EXPORT_MAX_ROWS} orders ends the row `failed` with `order-ops.export-too-many-rows`, nothing written.
 */
export class RunOrderExportService<C> {
  private readonly now: () => Date;

  constructor(private readonly deps: RunOrderExportDeps<C>) {
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * Runs the export row `id`; a row that is gone, over or unreadable is left alone or failed, and so is one whose
   * actor no longer sees every order of its store.
   */
  async run(ctx: C, id: string): Promise<void> {
    const job = await this.deps.jobs.byId(ctx, id);
    if (job === undefined || !RUNNABLE.includes(job.status)) return;
    const { request } = job;
    if (request === null) return this.fail(ctx, id, CATALOG_IMPORT_JOB_ERROR_CODES.FAILED);
    // A role lost since the request queued the row: refused as the request would be now (D4203).
    if (!(await this.deps.reads.holdsWholeStore(ctx, request.template)))
      return this.fail(ctx, id, ORDER_OPS_ERROR_CODES.LIST_STORE_REFUSED);
    await this.deps.jobs.markRunning(ctx, id, this.now());
    const ref = { exportId: id, format: job.format, mode: 'job' } as const;
    try {
      await settled(this.deps.meter, ref, () => this.write(ctx, job, request));
    } catch (error: unknown) {
      if (!(error instanceof OrderExportTooManyRowsError)) throw error;
      // The filter grew past the cap since it was queued: a settled refusal, not a fault to retry.
      await this.fail(ctx, id, error.code);
    }
  }

  /** Reads, writes and finishes one job; returns its row count. */
  private async write(ctx: C, job: OrderExportJob, request: OrderExportJobRequest): Promise<{ rowCount: number }> {
    const walk = { ...request, single: false, max: ORDER_EXPORT_MAX_ROWS };
    const rows = await readExportCells(this.deps.reads, ctx, walk);
    if (rows.length > ORDER_EXPORT_MAX_ROWS) throw new OrderExportTooManyRowsError();
    const ref = { storeId: job.storeId, exportId: job.id };
    const table = withoutIdleCollect(request.template, { header: request.header, rows });
    await this.deps.files.store(ctx, ref, await this.deps.files.write(job.format, table.header, table.rows));
    await this.finish(ctx, job, rows.length);
    return { rowCount: rows.length };
  }

  private async finish(ctx: C, job: OrderExportJob, rowCount: number): Promise<void> {
    const at = this.now();
    await this.deps.units.run(ctx, async (tx) => {
      await this.deps.jobs.finish(tx, job.id, { rowCount, at });
      await this.deps.activity.recordExport(tx, {
        exportId: job.id,
        storeId: job.storeId,
        template: job.request?.template ?? 'everything',
        format: job.format,
        rowCount,
      });
    });
  }

  private async fail(ctx: C, id: string, errorCode: string): Promise<void> {
    await this.deps.jobs.fail(ctx, id, { errorCode, at: this.now() });
  }
}
