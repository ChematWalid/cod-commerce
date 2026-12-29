import type { OrderListQuery, TrackingListQuery } from '@cod/shared';
import { deliveryExportRowOf } from '../domain/delivery-export-row';
import {
  cellsOf,
  type ExportColumnKey,
  type ExportTemplateId,
  isDeliveryTemplate,
  type OrderExportCell,
  orderExportRowOf,
  type OrderExportSource,
  type PlaceNameScript,
} from '../domain/order-export';
import type { OrderExportReadsPort } from '../domain/ports/order-export.port';

/** How an export walks the list: its query, place-name script, one page or every page, and when to stop reading. */
export interface ExportWalk {
  readonly query: OrderListQuery;
  readonly tracking?: TrackingListQuery;
  readonly template: ExportTemplateId;
  readonly columns: readonly ExportColumnKey[];
  readonly script: PlaceNameScript;
  readonly single: boolean;
  /** Reading stops once more rows than this were read, so the caller can tell the export is too large. */
  readonly max: number;
}

async function cellsOfPage<C>(
  reads: OrderExportReadsPort<C>,
  ctx: C,
  { template, columns }: Pick<ExportWalk, 'template' | 'columns'>,
  rows: readonly OrderExportSource[],
): Promise<OrderExportCell[][]> {
  if (!isDeliveryTemplate(template)) {
    return rows.map((source) => cellsOf(orderExportRowOf(source), columns));
  }
  const accounts = rows.flatMap((source) => source.tracking?.carrierAccountId ?? []);
  const names = await reads.carrierNames(ctx, [...new Set(accounts)]);
  const now = new Date();
  return rows.map((source) => {
    const carrier = names.get(source.tracking?.carrierAccountId ?? '') ?? '';
    return cellsOf(deliveryExportRowOf(source, carrier, now), columns);
  });
}

/** The cells of every page the export reads, in list order: one page, or each page after the last until none is left. */
export async function readExportCells<C>(
  reads: OrderExportReadsPort<C>,
  ctx: C,
  walk: ExportWalk,
): Promise<OrderExportCell[][]> {
  const cells: OrderExportCell[][] = [];
  let after = walk.query.after;
  for (;;) {
    const page = await reads.page(ctx, { ...walk.query, after }, walk.script, walk.tracking);
    cells.push(...(await cellsOfPage(reads, ctx, walk, page.rows)));
    if (walk.single || cells.length > walk.max || !page.hasNextPage || page.endCursor === null) return cells;
    after = page.endCursor;
  }
}
