import type { Provider } from '@nestjs/common';
import { AdjustStockService } from '../application/adjust-stock.service';
import { CorrectEntryService } from '../application/correct-entry.service';
import { CountBasis } from '../application/count-basis.service';
import { CountQuestions } from '../application/count-questions.service';
import { CountStockService } from '../application/count-stock.service';
import { DoubtedUnits } from '../application/doubted-units';
import { FillOrderCostsService } from '../application/fill-order-costs.service';
import { LocationBook } from '../application/locations/location-book.service';
import { MissingCostsListService } from '../application/missing-costs-list.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { StockGuardService } from '../application/stock-guard.service';
import { StockItemViews } from '../application/stock-item-views';
import { StockItemWriter } from '../application/stock-item-writer';
import { StockActors } from '../domain/ports/stock-actors.port';
import type { StockDeskPorts } from '../domain/ports/stock-desk.port';
import { AwaitingPickupQuery } from './awaiting-pickup.query';
import { CatalogStockProducts } from './catalog-stock-products';
import { CatalogStorefrontNews } from './catalog-storefront-news';
import { CatalogStockGuard } from './catalog-stock-guard';
import { InventoryItemRepository } from './inventory-item.repository';
import { InventoryTotalsReader } from './inventory-totals.reader';
import { StoreLocationsRepository } from './locations/store-locations.repository';
import { FillableGoods, FillablePackaging } from './missing-costs/fillable-costs';
import { MissingCostsRepository } from './missing-costs.repository';
import { OpenShipmentsQuery } from './open-shipments.query';
import { PackagingCostsRepository } from './packaging/packaging-costs.repository';
import { StockActivityAdapter } from './stock-activity.adapter';
import { StockEntriesQuery } from './stock-entries.query';
import { StockGuardSignals } from './stock-guard.signals';
import { StockRequestKeyRepository } from './stock-request-key.repository';
import { VendureStockActors } from './vendure-stock-actors';
import { VendureShelf } from './vendure-shelf';
import { VisibleOrdersAdapter } from './visible-orders.adapter';

export const STOCK_DESK_PORTS = Symbol('STOCK_DESK_PORTS');

type PortDependencies = [
  CatalogStockProducts,
  VendureShelf,
  InventoryItemRepository,
  LocationBook,
  StockActivityAdapter,
  OpenShipmentsQuery,
  StockRequestKeyRepository,
  VisibleOrdersAdapter,
  CatalogStorefrontNews,
];

type CorrectEntryDependencies = [
  StockDeskPorts,
  InventoryItemRepository,
  StockEntriesQuery,
  MovementRecorder,
  StockItemWriter,
];

export const STOCK_DESK_PROVIDERS: Provider[] = [
  CatalogStockProducts,
  StockActivityAdapter,
  AwaitingPickupQuery,
  StockRequestKeyRepository,
  MissingCostsRepository,
  PackagingCostsRepository,
  FillableGoods,
  FillablePackaging,
  StockEntriesQuery,
  StockGuardSignals,
  CatalogStockGuard,
  { provide: StockActors, useClass: VendureStockActors },
  {
    provide: STOCK_DESK_PORTS,
    useFactory: (
      ...[products, shelf, items, places, activity, shipments, requests, visibleOrders, storefront]: PortDependencies
    ): StockDeskPorts => ({
      products,
      shelf,
      items,
      places,
      activity,
      shipments,
      requests,
      visibleOrders,
      storefront,
    }),
    inject: [
      CatalogStockProducts,
      VendureShelf,
      InventoryItemRepository,
      LocationBook,
      StockActivityAdapter,
      OpenShipmentsQuery,
      StockRequestKeyRepository,
      VisibleOrdersAdapter,
      CatalogStorefrontNews,
    ],
  },
  {
    provide: StockItemWriter,
    useFactory: (ports: StockDeskPorts, recorder: MovementRecorder) => new StockItemWriter(ports, recorder),
    inject: [STOCK_DESK_PORTS, MovementRecorder],
  },
  {
    provide: StockGuardService,
    useFactory: ({ shelf, items }: StockDeskPorts, goods: InventoryTotalsReader, signals: StockGuardSignals) =>
      new StockGuardService({ shelf, items, goods, signals }),
    inject: [STOCK_DESK_PORTS, InventoryTotalsReader, StockGuardSignals],
  },
  {
    provide: CountStockService,
    useFactory: (ports: StockDeskPorts, writer: StockItemWriter) => new CountStockService(ports, writer),
    inject: [STOCK_DESK_PORTS, StockItemWriter],
  },
  {
    provide: AdjustStockService,
    useFactory: (ports: StockDeskPorts, writer: StockItemWriter) => new AdjustStockService(ports, writer),
    inject: [STOCK_DESK_PORTS, StockItemWriter],
  },
  {
    provide: CorrectEntryService,
    useFactory: (...[{ requests, shelf, places }, items, entries, recorder, writer]: CorrectEntryDependencies) =>
      new CorrectEntryService({ requests, shelf, places, items, entries, recorder, writer, now: () => new Date() }),
    inject: [STOCK_DESK_PORTS, InventoryItemRepository, StockEntriesQuery, MovementRecorder, StockItemWriter],
  },
  {
    provide: CountQuestions,
    useFactory: (
      { items, places, visibleOrders }: StockDeskPorts,
      basis: CountBasis,
      locations: StoreLocationsRepository,
      awaiting: AwaitingPickupQuery,
    ) => new CountQuestions({ items, places, visibleOrders, basis, locations, awaiting }),
    inject: [STOCK_DESK_PORTS, CountBasis, StoreLocationsRepository, AwaitingPickupQuery],
  },
  {
    provide: StockItemViews,
    useFactory: (ports: StockDeskPorts, doubts: DoubtedUnits) => new StockItemViews(ports, doubts),
    inject: [STOCK_DESK_PORTS, DoubtedUnits],
  },
  {
    provide: MissingCostsListService,
    useFactory: (goods: MissingCostsRepository, packaging: PackagingCostsRepository) =>
      new MissingCostsListService(goods, packaging),
    inject: [MissingCostsRepository, PackagingCostsRepository],
  },
  {
    provide: FillOrderCostsService,
    useFactory: ({ requests }: StockDeskPorts, goods: FillableGoods, packaging: FillablePackaging) =>
      new FillOrderCostsService({ requests, goods, packaging, now: () => new Date() }),
    inject: [STOCK_DESK_PORTS, FillableGoods, FillablePackaging],
  },
];
