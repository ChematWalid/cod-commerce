import { CodOrderGoodsWriter } from '@cod/plugin-order-intake';
import type { Provider } from '@nestjs/common';
import { GoodsSettlement } from '../application/goods-settlement.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { GoodsBackRepository } from './goods-back.repository';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { JournalledPlacesRepository } from './locations/journalled-places.repository';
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
  JournalledPlacesRepository,
  GoodsBackRepository,
  InventoryItemRepository,
  VendureShelf,
  MovementRecorder,
  GoodsSettlement,
];

export const INVENTORY_READERS = [OrderCostsReader, InventoryTotalsReader, StockItemLookup];

export const ORDER_STOCK_PROVIDERS: Provider[] = [
  SaleRecorder,
  GoodsBookRepository,
  OrderStockLocksAdapter,
  StockEventSignals,
  OrderEventsConsumer,
  ...INVENTORY_READERS,
  {
    provide: GoodsSettlement,
    useFactory: (goods: GoodsBookRepository, back: GoodsBackRepository, orders: CodOrderGoodsWriter) =>
      new GoodsSettlement({ goods, back, orders, now: () => new Date() }),
    inject: [GoodsBookRepository, GoodsBackRepository, CodOrderGoodsWriter],
  },
  {
    provide: OrderStockSync,
    useFactory: (...[locks, goods, places, back, items, shelf, movements, settlement]: SyncDependencies) =>
      new OrderStockSync({ locks, goods, places, back, items, shelf, movements, settlement }),
    inject: [
      OrderStockLocksAdapter,
      GoodsBookRepository,
      JournalledPlacesRepository,
      GoodsBackRepository,
      InventoryItemRepository,
      VendureShelf,
      MovementRecorder,
      GoodsSettlement,
    ],
  },
];
