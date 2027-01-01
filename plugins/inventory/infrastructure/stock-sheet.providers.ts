import type { Provider } from '@nestjs/common';
import { LocationBook } from '../application/locations/location-book.service';
import { CountStockService } from '../application/count-stock.service';
import { ApplySheetService } from '../application/sheet/apply-sheet.service';
import { ExportStockService } from '../application/sheet/export-stock.service';
import { ReviewSheetService } from '../application/sheet/review-sheet.service';
import { StockItemWriter } from '../application/stock-item-writer';
import type { StockDeskPorts } from '../domain/ports/stock-desk.port';
import { SHEET_ACTIVITY_LOG, SHEET_FILES } from '../domain/ports/stock-sheet.port';
import { SheetTelemetry } from '../domain/ports/sheet-telemetry.port';
import { SheetSignals } from './sheet.signals';
import { StockActivityAdapter } from './stock-activity.adapter';
import { STOCK_DESK_PORTS } from './stock-desk.providers';
import { StockRowsQuery } from './stock-rows.query';
import { StockSheetFiles } from './stock-sheet-files.adapter';

export const STOCK_SHEET_PROVIDERS: Provider[] = [
  { provide: SheetTelemetry, useClass: SheetSignals },
  { provide: SHEET_FILES, useClass: StockSheetFiles },
  { provide: SHEET_ACTIVITY_LOG, useExisting: StockActivityAdapter },
  {
    provide: ReviewSheetService,
    useFactory: (ports: StockDeskPorts) => new ReviewSheetService(ports),
    inject: [STOCK_DESK_PORTS],
  },
  {
    provide: ApplySheetService,
    useFactory: (ports: StockDeskPorts, counting: CountStockService, writer: StockItemWriter) =>
      new ApplySheetService(ports, counting, writer),
    inject: [STOCK_DESK_PORTS, CountStockService, StockItemWriter],
  },
  {
    provide: ExportStockService,
    useFactory: (rows: StockRowsQuery, files: StockSheetFiles, activity: StockActivityAdapter, places: LocationBook) =>
      new ExportStockService({ rows, files, activity, places }),
    inject: [StockRowsQuery, SHEET_FILES, StockActivityAdapter, LocationBook],
  },
];
