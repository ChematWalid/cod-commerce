import { VendureAdministratorNames } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import { DoubtedUnits } from '../application/doubted-units';
import { StockHistoryService } from '../application/stock-history.service';
import { StockListService } from '../application/stock-list.service';
import { StockSummaryService } from '../application/stock-summary.service';
import type { ListLocationPorts } from '../application/list-locations';
import { LocationBook } from '../application/locations/location-book.service';
import type { UnitsInDoubtReads } from '../domain/ports/units-in-doubt.port';
import { InventoryTotalsReader } from './inventory-totals.reader';
import { StoreLocationsRepository } from './locations/store-locations.repository';
import { StockEntriesQuery } from './stock-entries.query';
import { StockHistoryQuery } from './stock-history.query';
import { StockRowsQuery } from './stock-rows.query';
import { UnitsInDoubtQuery } from './units-in-doubt.query';
import { VisibleOrdersAdapter } from './visible-orders.adapter';

const LIST_LOCATION_PORTS = Symbol('LIST_LOCATION_PORTS');

type HistoryDependencies = [
  StockHistoryQuery,
  VisibleOrdersAdapter,
  VendureAdministratorNames,
  StoreLocationsRepository,
  StockEntriesQuery,
];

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
    provide: LIST_LOCATION_PORTS,
    useFactory: (locations: StoreLocationsRepository, places: LocationBook): ListLocationPorts => ({
      locations,
      places,
    }),
    inject: [StoreLocationsRepository, LocationBook],
  },
  {
    provide: StockListService,
    useFactory: (rows: StockRowsQuery, goods: InventoryTotalsReader, doubts: DoubtedUnits, placed: ListLocationPorts) =>
      new StockListService({ rows, goods, doubts, ...placed }),
    inject: [StockRowsQuery, InventoryTotalsReader, DoubtedUnits, LIST_LOCATION_PORTS],
  },
  {
    provide: StockSummaryService,
    useFactory: (rows: StockRowsQuery, totals: InventoryTotalsReader) => new StockSummaryService({ rows, totals }),
    inject: [StockRowsQuery, InventoryTotalsReader],
  },
  {
    provide: StockHistoryService,
    useFactory: (...[history, visibleOrders, members, locations, entries]: HistoryDependencies) =>
      new StockHistoryService({ history, visibleOrders, members, locations, entries }),
    inject: [
      StockHistoryQuery,
      VisibleOrdersAdapter,
      VendureAdministratorNames,
      StoreLocationsRepository,
      StockEntriesQuery,
    ],
  },
];
