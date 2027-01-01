import {
  type ImportFormat,
  STOCK_EXPORT_MAX,
  STOCK_SHEET_COLUMNS,
  type StockSheetColumn,
  ACTIVITY_ACTIONS,
} from '@cod/shared';
import type { StockCaller } from '../../domain/ports/stock-desk.port';
import type { StockRow, StockRows } from '../../domain/ports/stock-reads.port';
import type { SheetActivityLog, SheetFile, SheetFiles } from '../../domain/ports/stock-sheet.port';

export interface ExportPorts {
  readonly rows: Pick<StockRows, 'ofStore'>;
  readonly files: Pick<SheetFiles, 'write'>;
  readonly activity: SheetActivityLog;
}

export interface StockExport {
  readonly file: SheetFile;
  readonly isCut: boolean;
}

const CELL_OF: Readonly<Record<StockSheetColumn, (row: StockRow) => string | number | null>> = {
  variant_id: ({ variantId }) => variantId,
  sku: ({ sku }) => sku,
  name: ({ name }) => name,
  quantity: ({ onHand }) => onHand,
  low_quantity: ({ lowQuantity }) => lowQuantity,
  price: ({ unitCost }) => unitCost,
};

export class ExportStockService {
  constructor(private readonly ports: ExportPorts) {}

  async export(caller: StockCaller, format: ImportFormat, seesPrices: boolean): Promise<StockExport> {
    const found = await this.ports.rows.ofStore(caller.scope, caller.storeId, STOCK_EXPORT_MAX + 1);
    const rows = found.slice(0, STOCK_EXPORT_MAX);
    const columns = STOCK_SHEET_COLUMNS.filter((column) => column !== 'price' || seesPrices);
    const cells = rows.map((row) => columns.map((column) => CELL_OF[column](row)));
    const file = await this.ports.files.write(format, columns, cells);
    await this.ports.activity.recordSheet(caller, {
      action: ACTIVITY_ACTIONS.STOCK_EXPORTED,
      sheetId: caller.storeId,
      summary: `Stock exported: ${String(rows.length)} rows`,
      rowCount: rows.length,
    });
    return { file, isCut: found.length > rows.length };
  }
}
