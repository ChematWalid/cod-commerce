import { VendureAdministratorNames } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import { DoubtedUnits } from '../application/doubted-units';
import { StockHistoryService } from '../application/stock-history.service';
import { StockListService } from '../application/stock-list.service';
import { StockSummaryService } from '../application/stock-summary.service';
import type { UnitsInDoubtReads } from '../domain/ports/units-in-doubt.port';
import { InventoryTotalsReader } from './inventory-totals.reader';
import { StockHistoryQuery } from './stock-history.query';
import { StockRowsQuery } from './stock-rows.query';
import { UnitsInDoubtQuery } from './units-in-doubt.query';
import { VisibleOrdersAdapter } from './visible-orders.adapter';

export const STOCK_READS_PROVIDERS: Provider[] = [
  StockRowsQuery,
  StockHistoryQuery,
  VendureAdministratorNames,
  UnitsInDoubtQuery,
  {
    provide: DoubtedUnits,
    useFactory: (reads: UnitsInDoubtReads, visibleOrders: VisibleOrdersAdapter) =>
      new DoubtedUnits({ reads, visibleOrders }),
    inject: [UnitsInDoubtQuery, VisibleOrdersAdapter],
  },
  {
    provide: StockListService,
    useFactory: (rows: StockRowsQuery, goods: InventoryTotalsReader, doubts: DoubtedUnits) =>
      new StockListService({ rows, goods, doubts }),
    inject: [StockRowsQuery, InventoryTotalsReader, DoubtedUnits],
  },
  {
    provide: StockSummaryService,
    useFactory: (rows: StockRowsQuery, totals: InventoryTotalsReader) => new StockSummaryService({ rows, totals }),
    inject: [StockRowsQuery, InventoryTotalsReader],
  },
  {
    provide: StockHistoryService,
    useFactory: (history: StockHistoryQuery, visibleOrders: VisibleOrdersAdapter, members: VendureAdministratorNames) =>
      new StockHistoryService({ history, visibleOrders, members }),
    inject: [StockHistoryQuery, VisibleOrdersAdapter, VendureAdministratorNames],
  },
];
