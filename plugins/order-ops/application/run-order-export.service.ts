import { CATALOG_IMPORT_JOB_ERROR_CODES, type ExportJobStatus, ORDER_EXPORT_MAX_ROWS } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { OrderExportTooManyRowsError } from '../domain/errors';
import { type OrderExportJobRequest, withoutIdleColumns } from '../domain/order-export';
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
import { doneBy, endedBy, inWriteSpan } from './order-export-signals';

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
   * actor lost a key the export needs.
   */
  async run(ctx: C, id: string): Promise<void> {
    const job = await this.deps.jobs.byId(ctx, id);
    if (job === undefined || !RUNNABLE.includes(job.status)) return;
    const { request } = job;
    if (request === null) {
      await this.fail(ctx, id, CATALOG_IMPORT_JOB_ERROR_CODES.FAILED);
      return;
    }
    // A role lost since the request queued the row: refused as the request would be now (D4203).
    if (!(await this.deps.reads.mayStillExport(ctx, request))) {
      await this.fail(ctx, id, ORDER_OPS_ERROR_CODES.LIST_STORE_REFUSED);
      return;
    }
    await this.deps.jobs.markRunning(ctx, id, this.now());
    await this.writeAndCount(ctx, job, request);
  }

  private async writeAndCount(ctx: C, job: OrderExportJob, request: OrderExportJobRequest): Promise<void> {
    const { meter } = this.deps;
    const ref = { exportId: job.id, format: job.format, mode: 'job' } as const;
    const started = performance.now();
    try {
      const { rowCount, isEnded } = await inWriteSpan(meter, ref, () => this.write(ctx, job, request));
      if (isEnded) doneBy(meter, ref, started, rowCount);
    } catch (error: unknown) {
      const isRefused = error instanceof OrderExportTooManyRowsError;
      if (!isRefused || (await this.fail(ctx, job.id, error.code))) endedBy(meter, ref, started, error);
      if (!isRefused) throw error;
    }
  }

  /** Reads, writes and finishes one job; returns its row count. */
  private async write(
    ctx: C,
    job: OrderExportJob,
    request: OrderExportJobRequest,
  ): Promise<{ rowCount: number; isEnded: boolean }> {
    const walk = { ...request, single: false, max: ORDER_EXPORT_MAX_ROWS };
    const rows = await readExportCells(this.deps.reads, ctx, walk);
    if (rows.length > ORDER_EXPORT_MAX_ROWS) throw new OrderExportTooManyRowsError();
    const ref = { storeId: job.storeId, exportId: job.id };
    const table = withoutIdleColumns(request.columns, { header: request.header, rows });
    await this.deps.files.store(ctx, ref, await this.deps.files.write(job.format, table.header, table.rows));
    return { rowCount: rows.length, isEnded: await this.finish(ctx, job, rows.length) };
  }

  private async finish(ctx: C, job: OrderExportJob, rowCount: number): Promise<boolean> {
    const at = this.now();
    return this.deps.units.run(ctx, async (tx) => {
      if (!(await this.deps.jobs.finish(tx, job.id, { rowCount, at }))) return false;
      await this.deps.activity.recordExport(tx, {
        exportId: job.id,
        storeId: job.storeId,
        template: job.request?.template ?? 'everything',
        format: job.format,
        rowCount,
      });
      return true;
    });
  }

  private fail(ctx: C, id: string, errorCode: string): Promise<boolean> {
    return this.deps.jobs.fail(ctx, id, { errorCode, at: this.now() });
  }
}
