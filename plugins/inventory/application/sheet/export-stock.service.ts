import {
  type ImportFormat,
  LOCATIONS_TO_CHOOSE_MIN,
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

export interface ExportPorts {
  readonly rows: Pick<StockRows, 'onSaleIn'>;
  readonly files: Pick<SheetFiles, 'write'>;
  readonly activity: SheetActivityLog;
  readonly places: Pick<StockPlaces, 'openLocations' | 'atPlace'>;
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
    const locations = await this.locationsNamed(caller, rights);
    const isPlaced = locations.length > 0;
    const variantsMax = Math.floor(STOCK_EXPORT_MAX / (isPlaced ? locations.length : 1));
    const found = await this.ports.rows.onSaleIn(caller.scope, caller.storeId, variantsMax + 1);
    const rows = found.slice(0, variantsMax);
    const lines = isPlaced ? await this.linesAt(caller, rows, locations) : rows;
    const columns = STOCK_SHEET_COLUMNS.filter(
      (column) => (column !== 'price' || rights.seesPrices) && (column !== 'location' || isPlaced),
    );
    const cells = lines.map((row) => columns.map((column) => CELL_OF[column](row)));
    const file = await this.ports.files.write(format, columns, cells);
    await this.ports.activity.recordSheet(caller, {
      action: ACTIVITY_ACTIONS.STOCK_EXPORTED,
      sheetId: caller.storeId,
      summary: `Stock exported: ${String(lines.length)} rows`,
      rowCount: lines.length,
    });
    return { file, isCut: found.length > rows.length };
  }

  private async locationsNamed(
    caller: StockCaller,
    { namesLocations = false }: SheetRights,
  ): Promise<readonly StockLocation[]> {
    const open = namesLocations ? await this.ports.places.openLocations(caller) : [];
    return open.length < LOCATIONS_TO_CHOOSE_MIN ? [] : open;
  }

  private async linesAt(
    caller: StockCaller,
    rows: readonly StockRow[],
    locations: readonly StockLocation[],
  ): Promise<readonly ExportRow[]> {
    const variantIds = rows.map(({ variantId }) => variantId);
    const units = await this.ports.places.atPlace(caller, variantIds);
    return rows.flatMap((row) =>
      locations.map((location) => ({
        ...row,
        location: labelOf(locations, location),
        onHand: units.get(row.variantId)?.get(location.id) ?? 0,
      })),
    );
  }
}
