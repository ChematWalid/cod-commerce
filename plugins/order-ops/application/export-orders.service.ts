import {
  type ImportFormat,
  ORDER_EXPORT_MAX_ROWS,
  ORDER_EXPORT_SYNC_MAX_ROWS,
  ORDER_LIST_PAGE_MAX,
  type OrderExportView,
  type OrderListQuery,
  type TrackingListQuery,
  type Snowflake,
} from '@cod/shared';
import { OrderExportTooManyRowsError } from '../domain/errors';
import type { OrderOpsMeter } from '../domain/ports/order-ops-meter.port';
import { endedBy, settled } from './order-export-signals';
import {
  downloadNameOf,
  type ExportColumnKey,
  type ExportTemplateId,
  isDeliveryTemplate,
  headerIdsOf,
  type OrderExportJobRequest,
  type PlaceNameScript,
  withoutIdleCollect,
} from '../domain/order-export';
import type {
  NewOrderExportJob,
  OrderExportActivityPort,
  OrderExportFilesPort,
  OrderExportJobsPort,
  OrderExportQueuePort,
  OrderExportReadsPort,
  OrderExportUnitOfWork,
} from '../domain/ports/order-export.port';
import { readExportCells } from './order-export-cells';

/** One export as the API asks it: the store and list query already within the caller's export reach (D4203). */
export interface OrderExportRequest {
  readonly storeId: Snowflake;
  /** `all`: every order the query finds; `page`: the orders the page shows, named in `query.ids`. */
  readonly scope: 'all' | 'page';
  readonly template: ExportTemplateId;
  /** The template's columns its requester may see, kept with the job. */
  readonly columns: readonly ExportColumnKey[];
  readonly format: ImportFormat;
  readonly query: OrderListQuery;
  /** The tracking page's filters; a deliveries export only. */
  readonly tracking?: TrackingListQuery;
  readonly script: PlaceNameScript;
  /** A column header's text from its i18n id, in the caller's language. */
  readonly label: (headerId: string) => string;
}

/** What {@link ExportOrdersService} runs through. */
export interface ExportOrdersDeps<C> {
  readonly reads: OrderExportReadsPort<C>;
  readonly files: OrderExportFilesPort<C>;
  readonly jobs: Pick<OrderExportJobsPort<C>, 'create'>;
  readonly units: OrderExportUnitOfWork<C>;
  readonly queue: OrderExportQueuePort<C>;
  readonly activity: OrderExportActivityPort<C>;
  readonly ids: { next(): string };
  readonly meter: OrderOpsMeter;
  readonly now?: () => Date;
}

/** An export settled: its id, the store's query and what the worker or the request writes. */
interface ExportOrder {
  readonly id: string;
  readonly storeId: string;
  readonly format: ImportFormat;
  readonly request: OrderExportJobRequest;
}

/**
 * The query of one store's export, read from the first row: `all` walks every page, and `page` re-reads the ids the
 * page showed (at most one page) under the caller's reach, so the page's cursor and size go.
 */
function exportQueryOf(request: OrderExportRequest): OrderListQuery {
  return {
    ...request.query,
    storeIds: [request.storeId],
    after: undefined,
    before: undefined,
    limit: ORDER_LIST_PAGE_MAX,
  };
}

/**
 * "Export orders" (D4207, D4209): one store's orders as the list's query finds them, or the one page it shows, in a
 * template's columns, as CSV or xlsx in the private bucket. The size is counted first, bounded: up to
 * {@link ORDER_EXPORT_SYNC_MAX_ROWS} orders the file is written now and answered with a presigned download; above, a
 * `queued` row goes to the `imports-exports` worker and the dashboard polls it; above {@link ORDER_EXPORT_MAX_ROWS}
 * the export is refused before anything is written. The export row and its activity row commit together.
 */
export class ExportOrdersService<C> {
  private readonly now: () => Date;

  constructor(private readonly deps: ExportOrdersDeps<C>) {
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * Writes the export now (`done`, with its download link) or queues it (`queued`).
   * @throws {@link OrderExportTooManyRowsError} when the query finds more than {@link ORDER_EXPORT_MAX_ROWS} orders
   * @throws {@link OrderListRefusedError} for a filter or cursor the list refuses
   */
  async export(ctx: C, request: OrderExportRequest): Promise<OrderExportView> {
    const query = exportQueryOf(request);
    const { template, columns, script, format, storeId, tracking } = request;
    const header = headerIdsOf(columns).map(request.label);
    const order: ExportOrder = {
      id: this.deps.ids.next(),
      storeId,
      format,
      request: { template, columns, query, tracking, header, script },
    };
    const queued = request.scope === 'all' && (await this.isLarge(ctx, order));
    return queued ? this.queue(ctx, order) : this.writeNow(ctx, order, request.scope === 'page');
  }

  /** Counted no further than one past the cap: above the cap refused, above the sync bound queued. */
  private async isLarge(ctx: C, order: ExportOrder): Promise<boolean> {
    const started = performance.now();
    const count = await this.deps.reads.countUpTo(
      ctx,
      order.request.query,
      ORDER_EXPORT_MAX_ROWS + 1,
      order.request.tracking,
    );
    if (count > ORDER_EXPORT_MAX_ROWS) {
      const error = new OrderExportTooManyRowsError();
      endedBy(this.deps.meter, { exportId: order.id, format: order.format, mode: 'sync' }, started, error);
      throw error;
    }
    return count > ORDER_EXPORT_SYNC_MAX_ROWS;
  }

  private writeNow(ctx: C, order: ExportOrder, single: boolean): Promise<OrderExportView> {
    const ref = { exportId: order.id, format: order.format, mode: 'sync' } as const;
    return settled(this.deps.meter, ref, () => this.write(ctx, order, single));
  }

  private async write(ctx: C, order: ExportOrder, single: boolean): Promise<OrderExportView> {
    const { request } = order;
    const walk = { ...request, single, max: ORDER_EXPORT_MAX_ROWS };
    const rows = await readExportCells(this.deps.reads, ctx, walk);
    const ref = { storeId: order.storeId, exportId: order.id };
    const table = withoutIdleCollect(request.columns, { header: request.header, rows });
    await this.deps.files.store(ctx, ref, await this.deps.files.write(order.format, table.header, table.rows));
    await this.deps.units.run(ctx, async (tx) => {
      await this.deps.jobs.create(tx, this.jobOf(order, 'done', rows.length));
      await this.deps.activity.recordExport(tx, {
        ...ref,
        template: request.template,
        format: order.format,
        rowCount: rows.length,
      });
    });
    const name = downloadNameOf(order.storeId, this.now(), isDeliveryTemplate(request.template));
    const downloadUrl = await this.deps.files.downloadUrl(ctx, ref, { name, format: order.format });
    return { id: order.id, status: 'done', format: order.format, rowCount: rows.length, downloadUrl, errorCode: null };
  }

  /** Stores a `queued` row, then hands it to the worker once it committed; its activity row comes with the file. */
  private async queue(ctx: C, order: ExportOrder): Promise<OrderExportView> {
    await this.deps.units.run(ctx, (tx) => this.deps.jobs.create(tx, this.jobOf(order, 'queued', 0)));
    await this.deps.queue.enqueue(ctx, { storeId: order.storeId, exportId: order.id });
    this.deps.meter.exportQueued(order.id, order.format);
    return { id: order.id, status: 'queued', format: order.format, rowCount: 0, downloadUrl: null, errorCode: null };
  }

  private jobOf(order: ExportOrder, status: NewOrderExportJob['status'], rowCount: number): NewOrderExportJob {
    return { ...order, status, rowCount, at: this.now() };
  }
}
