import type { Provider } from '@nestjs/common';
import { AdjustStockService } from '../application/adjust-stock.service';
import { CountStockService } from '../application/count-stock.service';
import { DoubtedUnits } from '../application/doubted-units';
import { FillOrderCostsService } from '../application/fill-order-costs.service';
import { LocationBook } from '../application/locations/location-book.service';
import { MissingCostsListService } from '../application/missing-costs-list.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { StockItemViews } from '../application/stock-item-views';
import { StockItemWriter } from '../application/stock-item-writer';
import type { StockDeskPorts } from '../domain/ports/stock-desk.port';
import { CatalogStockProducts } from './catalog-stock-products';
import { CatalogStorefrontNews } from './catalog-storefront-news';
import { InventoryItemRepository } from './inventory-item.repository';
import { FillableGoods, FillablePackaging } from './missing-costs/fillable-costs';
import { MissingCostsRepository } from './missing-costs.repository';
import { OpenShipmentsQuery } from './open-shipments.query';
import { PackagingCostsRepository } from './packaging/packaging-costs.repository';
import { StockActivityAdapter } from './stock-activity.adapter';
import { StockRequestKeyRepository } from './stock-request-key.repository';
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

export const STOCK_DESK_PROVIDERS: Provider[] = [
  CatalogStockProducts,
  StockActivityAdapter,
  OpenShipmentsQuery,
  StockRequestKeyRepository,
  VisibleOrdersAdapter,
  MissingCostsRepository,
  PackagingCostsRepository,
  FillableGoods,
  FillablePackaging,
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
