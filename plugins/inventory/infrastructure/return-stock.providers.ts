import type { Provider } from '@nestjs/common';
import { ApplyReturnService } from '../application/apply-return.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { ReverseReturnService } from '../application/reverse-return.service';
import { GoodsBackRepository } from './goods-back.repository';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryEventKeyRepository } from './inventory-event-key.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { OrderStockLocksAdapter } from './order-stock-locks.adapter';
import { ReturnEventsConsumer } from './return-events.consumer';
import { VendureShelf } from './vendure-shelf';

type ReturnDependencies = [
  OrderStockSync,
  InventoryEventKeyRepository,
  OrderStockLocksAdapter,
  GoodsBookRepository,
  GoodsBackRepository,
  InventoryItemRepository,
  VendureShelf,
  MovementRecorder,
];

const RETURN_DEPENDENCIES = [
  OrderStockSync,
  InventoryEventKeyRepository,
  OrderStockLocksAdapter,
  GoodsBookRepository,
  GoodsBackRepository,
  InventoryItemRepository,
  VendureShelf,
  MovementRecorder,
];

export const RETURN_STOCK_PROVIDERS: Provider[] = [
  GoodsBackRepository,
  InventoryEventKeyRepository,
  ReturnEventsConsumer,
  {
    provide: ApplyReturnService,
    useFactory: (...[orders, keys, locks, goods, back, items, shelf, movements]: ReturnDependencies) =>
      new ApplyReturnService({ orders, keys, locks, goods, back, items, shelf, movements }),
    inject: RETURN_DEPENDENCIES,
  },
  {
    provide: ReverseReturnService,
    useFactory: (...[orders, keys, locks, goods, back, items, shelf, movements]: ReturnDependencies) =>
      new ReverseReturnService({ orders, keys, locks, goods, back, items, shelf, movements }),
    inject: RETURN_DEPENDENCIES,
  },
];
