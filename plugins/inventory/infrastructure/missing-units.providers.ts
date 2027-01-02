import type { Provider } from '@nestjs/common';
import { GoodsSettlement } from '../application/goods-settlement.service';
import { LocationBook } from '../application/locations/location-book.service';
import { ShelfPlacer } from '../application/locations/shelf-placer.service';
import { MissingListService } from '../application/missing-list.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { PackagingFollower } from '../application/packaging/packaging-follower.service';
import { SettleMissingService } from '../application/settle-missing.service';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { MissingGoodsRepository } from './missing-goods.repository';
import { MissingSettledOutbox } from './missing-settled.outbox';
import { MissingUnitsQuery } from './missing-units.query';
import { OrderStockLocksAdapter } from './order-stock-locks.adapter';
import { StockActivityAdapter } from './stock-activity.adapter';
import { StockRequestKeyRepository } from './stock-request-key.repository';
import { VendureShelf } from './vendure-shelf';
import { VisibleOrdersAdapter } from './visible-orders.adapter';

type SettleDependencies = [
  StockRequestKeyRepository,
  MissingGoodsRepository,
  OrderStockLocksAdapter,
  GoodsBookRepository,
  InventoryItemRepository,
  VendureShelf,
  LocationBook,
  ShelfPlacer,
  MovementRecorder,
  MissingSettledOutbox,
  StockActivityAdapter,
  GoodsSettlement,
  PackagingFollower,
];

export const MISSING_UNITS_PROVIDERS: Provider[] = [
  MissingGoodsRepository,
  MissingUnitsQuery,
  MissingSettledOutbox,
  {
    provide: MissingListService,
    useFactory: (missing: MissingUnitsQuery, visibleOrders: VisibleOrdersAdapter) =>
      new MissingListService({ missing, visibleOrders }),
    inject: [MissingUnitsQuery, VisibleOrdersAdapter],
  },
  {
    provide: SettleMissingService,
    useFactory: (...[requests, missing, locks, goods, items, shelf, places, placer, ...rest]: SettleDependencies) => {
      const [movements, events, activity, settlement, packaging] = rest;
      return new SettleMissingService({
        ...{ requests, missing, locks, goods, items, shelf, places, placer },
        ...{ movements, events, activity, settlement, packaging },
        now: () => new Date(),
      });
    },
    inject: [
      StockRequestKeyRepository,
      MissingGoodsRepository,
      OrderStockLocksAdapter,
      GoodsBookRepository,
      InventoryItemRepository,
      VendureShelf,
      LocationBook,
      ShelfPlacer,
      MovementRecorder,
      MissingSettledOutbox,
      StockActivityAdapter,
      GoodsSettlement,
      PackagingFollower,
    ],
  },
];
