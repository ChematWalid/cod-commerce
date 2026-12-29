import {
  type ImportFormat,
  STOCK_EXPORT_MAX,
  STOCK_SHEET_COLUMNS,
  type StockSheetColumn,
  ACTIVITY_ACTIONS,
} from '@cod/shared';
import type { StockLocation } from '../../domain/locations/stock-location';
import type { StockCaller, StockPlaces } from '../../domain/ports/stock-desk.port';
import type { StockRow, StockRows } from '../../domain/ports/stock-reads.port';
import type { SheetActivityLog, SheetFile, SheetFiles } from '../../domain/ports/stock-sheet.port';
import type { SheetRights } from '../../domain/sheet-verdict';
import { LOCATIONS_TO_CHOOSE_MIN } from '../../domain/constants';

export interface ExportPorts {
  readonly rows: Pick<StockRows, 'ofStore'>;
  readonly files: Pick<SheetFiles, 'write'>;
  readonly activity: SheetActivityLog;
  readonly places: Pick<StockPlaces, 'openLocations' | 'unitsAt'>;
}

export interface StockExport {
  readonly file: SheetFile;
  readonly isCut: boolean;
}

interface ExportRow extends StockRow {
  readonly location?: string;
}

const CELL_OF: Readonly<Record<StockSheetColumn, (row: ExportRow) => string | number | null>> = {
  variant_id: ({ variantId }) => variantId,
  sku: ({ sku }) => sku,
  name: ({ name }) => name,
  location: ({ location }) => location ?? null,
  quantity: ({ onHand }) => onHand,
  low_quantity: ({ lowQuantity }) => lowQuantity,
  price: ({ unitCost }) => unitCost,
};

const labelOf = (open: readonly StockLocation[], { id, name }: StockLocation): string =>
  open.filter((each) => each.name.trim().toLowerCase() === name.trim().toLowerCase()).length > 1 ? id : name;

export class ExportStockService {
  constructor(private readonly ports: ExportPorts) {}

  async export(caller: StockCaller, format: ImportFormat, rights: SheetRights): Promise<StockExport> {
    const found = await this.ports.rows.ofStore(caller.scope, caller.storeId, STOCK_EXPORT_MAX + 1);
    const rows = found.slice(0, STOCK_EXPORT_MAX);
    const lines = await this.linesOf(caller, rows, rights);
    const isPlaced = lines.some(({ location }) => location !== undefined);
    const columns = STOCK_SHEET_COLUMNS.filter(
      (column) => (column !== 'price' || rights.seesPrices) && (column !== 'location' || isPlaced),
    );
    const cells = lines.map((row) => columns.map((column) => CELL_OF[column](row)));
    const file = await this.ports.files.write(format, columns, cells);
    await this.ports.activity.recordSheet(caller, {
      action: ACTIVITY_ACTIONS.STOCK_EXPORTED,
      sheetId: caller.storeId,
      summary: `Stock exported: ${String(rows.length)} rows`,
      rowCount: rows.length,
    });
    return { file, isCut: found.length > rows.length };
  }

  private async linesOf(
    caller: StockCaller,
    rows: readonly StockRow[],
    { namesLocations = false }: SheetRights,
  ): Promise<readonly ExportRow[]> {
    const open = namesLocations ? await this.ports.places.openLocations(caller) : [];
    if (open.length < LOCATIONS_TO_CHOOSE_MIN) return rows;
    const variantIds = rows.map(({ variantId }) => variantId);
    const units: [StockLocation, ReadonlyMap<string, number>][] = [];
    for (const location of open) {
      units.push([location, await this.ports.places.unitsAt(caller, variantIds, location.id)]);
    }
    return rows.flatMap((row) =>
      units.map(([location, held]) => ({
        ...row,
        location: labelOf(open, location),
        onHand: held.get(row.variantId) ?? 0,
      })),
    );
  }
}
