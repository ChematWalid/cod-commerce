import { VendureAdministratorNames } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import { StockHistoryService } from '../application/stock-history.service';
import { StockListService } from '../application/stock-list.service';
import { StockSummaryService } from '../application/stock-summary.service';
import { LocationBook } from '../application/locations/location-book.service';
import { InventoryTotalsReader } from './inventory-totals.reader';
import { StoreLocationsRepository } from './locations/store-locations.repository';
import { StockHistoryQuery } from './stock-history.query';
import { StockRowsQuery } from './stock-rows.query';
import { VisibleOrdersAdapter } from './visible-orders.adapter';

export const STOCK_READS_PROVIDERS: Provider[] = [
  StockRowsQuery,
  StockHistoryQuery,
  VendureAdministratorNames,
  {
    provide: StockListService,
    useFactory: (
      rows: StockRowsQuery,
      goods: InventoryTotalsReader,
      locations: StoreLocationsRepository,
      places: LocationBook,
    ) => new StockListService({ rows, goods, locations, places }),
    inject: [StockRowsQuery, InventoryTotalsReader, StoreLocationsRepository, LocationBook],
  },
  {
    provide: StockSummaryService,
    useFactory: (rows: StockRowsQuery, totals: InventoryTotalsReader) => new StockSummaryService({ rows, totals }),
    inject: [StockRowsQuery, InventoryTotalsReader],
  },
  {
    provide: StockHistoryService,
    useFactory: (
      history: StockHistoryQuery,
      visibleOrders: VisibleOrdersAdapter,
      members: VendureAdministratorNames,
      locations: StoreLocationsRepository,
    ) => new StockHistoryService({ history, visibleOrders, members, locations }),
    inject: [StockHistoryQuery, VisibleOrdersAdapter, VendureAdministratorNames, StoreLocationsRepository],
  },
];
