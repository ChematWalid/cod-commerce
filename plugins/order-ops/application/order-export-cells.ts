import type { OrderExportColumnKey, OrderListQuery } from '@cod/shared';
import { cellsOf, type OrderExportCell, orderExportRowOf, type PlaceNameScript } from '../domain/order-export';
import type { OrderExportReadsPort } from '../domain/ports/order-export.port';

/** How an export walks the list: its query, place-name script, one page or every page, and when to stop reading. */
export interface ExportWalk {
  readonly query: OrderListQuery;
  readonly script: PlaceNameScript;
  readonly single: boolean;
  /** Reading stops once more rows than this were read, so the caller can tell the export is too large. */
  readonly max: number;
}

/** The cells of every page the export reads, in list order: one page, or each page after the last until none is left. */
export async function readExportCells<C>(
  reads: OrderExportReadsPort<C>,
  ctx: C,
  walk: ExportWalk,
  columns: readonly OrderExportColumnKey[],
): Promise<OrderExportCell[][]> {
  const cells: OrderExportCell[][] = [];
  let after = walk.query.after;
  for (;;) {
    const page = await reads.page(ctx, { ...walk.query, after }, walk.script);
    for (const source of page.rows) cells.push(cellsOf(orderExportRowOf(source), columns));
    if (walk.single || cells.length > walk.max || !page.hasNextPage || page.endCursor === null) return cells;
    after = page.endCursor;
  }
}
