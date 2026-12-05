import {
  type ImportFormat,
  ORDER_EXPORT_MAX_ROWS,
  ORDER_EXPORT_SYNC_MAX_ROWS,
  ORDER_LIST_PAGE_MAX,
  type OrderExportTemplateId,
  type OrderExportView,
  type OrderListQuery,
  type Snowflake,
} from '@cod/shared';
import { OrderExportTooManyRowsError } from '../domain/errors';
import {
  cellsOf,
  headerIdsOf,
  type OrderExportCell,
  orderExportRowOf,
  type PlaceNameScript,
  templateColumnsOf,
} from '../domain/order-export';
import type {
  OrderExportActivityPort,
  OrderExportFilesPort,
  OrderExportReadsPort,
} from '../domain/ports/order-export.port';

/** One export as the API asks it: the store and list query already within the caller's export reach (D4203). */
export interface OrderExportRequest {
  readonly storeId: Snowflake;
  /** `all`: every order the query finds; `page`: the one page its cursor and limit name. */
  readonly scope: 'all' | 'page';
  readonly template: OrderExportTemplateId;
  readonly format: ImportFormat;
  readonly query: OrderListQuery;
  readonly script: PlaceNameScript;
  /** A column header's text from its i18n id, in the caller's language. */
  readonly label: (headerId: string) => string;
}

/** What {@link ExportOrdersService} runs through. */
export interface ExportOrdersDeps<C> {
  readonly reads: OrderExportReadsPort<C>;
  readonly files: OrderExportFilesPort<C>;
  readonly activity: OrderExportActivityPort<C>;
  readonly ids: { next(): string };
  readonly now?: () => Date;
}

/** The base of a download's name, followed by `-<storeId>-<date>.<extension>` (ascii only, D2208). */
const DOWNLOAD_BASE = 'orders';
const DATE_LENGTH = 'YYYY-MM-DD'.length;

/** The query of one store's export; `all` walks every page from the first, so the page's cursor and size go. */
function exportQueryOf(request: OrderExportRequest): OrderListQuery {
  const query = { ...request.query, storeIds: [request.storeId] };
  if (request.scope === 'page') return query;
  return { ...query, after: undefined, before: undefined, limit: ORDER_LIST_PAGE_MAX };
}

/**
 * "Export orders" (D4207, D4209): one store's orders as the list's query finds them, or the one page it shows, in a
 * template's columns, as CSV or xlsx in the private bucket, answered with a presigned download. The size is counted
 * first, bounded: above {@link ORDER_EXPORT_MAX_ROWS} the export is refused before anything is read or written.
 */
export class ExportOrdersService<C> {
  private readonly now: () => Date;

  constructor(private readonly deps: ExportOrdersDeps<C>) {
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * Writes the export and answers it `done` with its download link.
   * @throws {@link OrderExportTooManyRowsError} when the query finds more than {@link ORDER_EXPORT_MAX_ROWS} orders
   * @throws {@link OrderListRefusedError} for a filter or cursor the list refuses
   */
  async export(ctx: C, request: OrderExportRequest): Promise<OrderExportView> {
    const query = exportQueryOf(request);
    if (request.scope === 'all') await this.checkSize(ctx, query);
    const columns = templateColumnsOf(request.template);
    const rows = await this.cellsOf(ctx, { query, script: request.script, single: request.scope === 'page' }, columns);
    const header = headerIdsOf(columns).map(request.label);
    const id = this.deps.ids.next();
    const ref = { storeId: request.storeId, exportId: id };
    await this.deps.files.store(ctx, ref, await this.deps.files.write(request.format, header, rows));
    const { template, format } = request;
    await this.deps.activity.recordExport(ctx, { ...ref, template, format, rowCount: rows.length });
    const name = `${DOWNLOAD_BASE}-${request.storeId}-${this.now().toISOString().slice(0, DATE_LENGTH)}`;
    const downloadUrl = await this.deps.files.downloadUrl(ctx, ref, { name, format });
    return { id, status: 'done', format, rowCount: rows.length, downloadUrl, errorCode: null };
  }

  // shortcut: an export above ORDER_EXPORT_SYNC_MAX_ROWS is refused until the queued export lands (Task 8b).
  private async checkSize(ctx: C, query: OrderListQuery): Promise<void> {
    const count = await this.deps.reads.countUpTo(ctx, query, ORDER_EXPORT_MAX_ROWS + 1);
    if (count > ORDER_EXPORT_SYNC_MAX_ROWS) throw new OrderExportTooManyRowsError();
  }

  /** The cells of every page the export reads, in list order. */
  private async cellsOf(
    ctx: C,
    walk: { readonly query: OrderListQuery; readonly script: PlaceNameScript; readonly single: boolean },
    columns: ReturnType<typeof templateColumnsOf>,
  ): Promise<OrderExportCell[][]> {
    const cells: OrderExportCell[][] = [];
    let after = walk.query.after;
    for (;;) {
      const page = await this.deps.reads.page(ctx, { ...walk.query, after }, walk.script);
      for (const source of page.rows) cells.push(cellsOf(orderExportRowOf(source), columns));
      if (walk.single || !page.hasNextPage || page.endCursor === null) return cells;
      after = page.endCursor;
    }
  }
}
