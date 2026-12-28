import type { Provider } from '@nestjs/common';
import { ApplyReturnService } from '../application/apply-return.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { GoodsBackRepository } from './goods-back.repository';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryEventKeyRepository } from './inventory-event-key.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { OrderStockLocksAdapter } from './order-stock-locks.adapter';
import { ReturnProcessedConsumer } from './return-processed.consumer';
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

export const RETURN_STOCK_PROVIDERS: Provider[] = [
  GoodsBackRepository,
  InventoryEventKeyRepository,
  ReturnProcessedConsumer,
  {
    provide: ApplyReturnService,
    useFactory: (...[orders, keys, locks, goods, back, items, shelf, movements]: ReturnDependencies) =>
      new ApplyReturnService({ orders, keys, locks, goods, back, items, shelf, movements }),
    inject: [
      OrderStockSync,
      InventoryEventKeyRepository,
      OrderStockLocksAdapter,
      GoodsBookRepository,
      GoodsBackRepository,
      InventoryItemRepository,
      VendureShelf,
      MovementRecorder,
    ],
  },
];
