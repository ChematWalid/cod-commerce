import { CodOrderGoodsWriter } from '@cod/plugin-order-intake';
import type { Provider } from '@nestjs/common';
import { GoodsSettlement } from '../application/goods-settlement.service';
import { ShelfPlacer } from '../application/locations/shelf-placer.service';
import { LossJournal } from '../application/loss-journal';
import { MovementRecorder } from '../application/movement-recorder.service';
import { PackagingFollower } from '../application/packaging/packaging-follower.service';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { GoodsBackRepository } from './goods-back.repository';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { LostPlacesRepository } from './locations/lost-places.repository';
import { SaleRecorder } from './sale.recorder';
import { InventoryTotalsReader } from './inventory-totals.reader';
import { OrderCostsReader } from './order-costs.reader';
import { OrderEventsConsumer } from './order-events.consumer';
import { OrderStockLocksAdapter } from './order-stock-locks.adapter';
import { StockEventSignals } from './stock-event.signals';
import { StockItemLookup } from './stock-item.lookup';
import { VendureShelf } from './vendure-shelf';

type SyncDependencies = [
  OrderStockLocksAdapter,
  GoodsBookRepository,
  GoodsBackRepository,
  InventoryItemRepository,
  VendureShelf,
  MovementRecorder,
  GoodsSettlement,
  LossJournal,
  LostPlacesRepository,
  PackagingFollower,
];

export const INVENTORY_READERS = [OrderCostsReader, InventoryTotalsReader, StockItemLookup];

export const ORDER_STOCK_PROVIDERS: Provider[] = [
  SaleRecorder,
  GoodsBookRepository,
  OrderStockLocksAdapter,
  StockEventSignals,
  OrderEventsConsumer,
  LostPlacesRepository,
  ...INVENTORY_READERS,
  {
    provide: GoodsSettlement,
    useFactory: (goods: GoodsBookRepository, back: GoodsBackRepository, orders: CodOrderGoodsWriter) =>
      new GoodsSettlement({ goods, back, orders, now: () => new Date() }),
    inject: [GoodsBookRepository, GoodsBackRepository, CodOrderGoodsWriter],
  },
  {
    provide: LossJournal,
    useFactory: (placer: ShelfPlacer, lost: LostPlacesRepository, movements: MovementRecorder) =>
      new LossJournal({ placer, lost, movements }),
    inject: [ShelfPlacer, LostPlacesRepository, MovementRecorder],
  },
  {
    provide: OrderStockSync,
    useFactory: (
      ...[locks, goods, back, items, shelf, movements, settlement, losses, lost, packaging]: SyncDependencies
    ) => new OrderStockSync({ locks, goods, back, items, shelf, movements, settlement, losses, lost, packaging }),
    inject: [
      OrderStockLocksAdapter,
      GoodsBookRepository,
      GoodsBackRepository,
      InventoryItemRepository,
      VendureShelf,
      MovementRecorder,
      GoodsSettlement,
      LossJournal,
      LostPlacesRepository,
      PackagingFollower,
    ],
  },
];
