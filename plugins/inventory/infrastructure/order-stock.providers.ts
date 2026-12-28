import type { Provider } from '@nestjs/common';
import { MovementRecorder } from '../application/movement-recorder.service';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { GoodsBookRepository } from './goods-book.repository';
import { GoodsMoveRecorder } from './goods-move.recorder';
import { InventoryTotalsReader } from './inventory-totals.reader';
import { OrderCostsReader } from './order-costs.reader';
import { OrderEventsConsumer } from './order-events.consumer';
import { OrderStockLocksAdapter } from './order-stock-locks.adapter';
import { StockEventSignals } from './stock-event.signals';

export const INVENTORY_READERS = [OrderCostsReader, InventoryTotalsReader];

export const ORDER_STOCK_PROVIDERS: Provider[] = [
  GoodsMoveRecorder,
  GoodsBookRepository,
  OrderStockLocksAdapter,
  StockEventSignals,
  OrderEventsConsumer,
  ...INVENTORY_READERS,
  {
    provide: OrderStockSync,
    useFactory: (locks: OrderStockLocksAdapter, goods: GoodsBookRepository, movements: MovementRecorder) =>
      new OrderStockSync({ locks, goods, movements }),
    inject: [OrderStockLocksAdapter, GoodsBookRepository, MovementRecorder],
  },
];
