import { RETURNED_STOCK_REGISTRAR, type ReturnedStockRegistrar } from '@cod/plugin-returns';
import { Inject, Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { ApplyReturnService } from '../application/apply-return.service';
import { GoodsSettlement } from '../application/goods-settlement.service';
import { ShelfPlacer } from '../application/locations/shelf-placer.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { ReverseReturnService } from '../application/reverse-return.service';
import { GoodsBackRepository } from './goods-back.repository';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { OrderStockLocksAdapter } from './order-stock-locks.adapter';
import { VendureShelf } from './vendure-shelf';

@Injectable()
export class ReturnedStockRegistration implements OnModuleInit {
  constructor(
    private readonly returns: ApplyReturnService,
    private readonly reversals: ReverseReturnService,
    private readonly placer: ShelfPlacer,
    @Inject(RETURNED_STOCK_REGISTRAR) private readonly registrar: ReturnedStockRegistrar,
  ) {}

  onModuleInit(): void {
    this.registrar.register({
      processed: (tx, goods) => this.returns.apply(tx, goods),
      reversed: (tx, goods) => this.reversals.apply(tx, goods),
      refusalOf: (scope, storeId, locationId) => this.placer.refusalOf({ scope, storeId }, locationId),
    });
  }
}

type ReturnDependencies = [
  OrderStockSync,
  OrderStockLocksAdapter,
  GoodsBookRepository,
  GoodsBackRepository,
  InventoryItemRepository,
  VendureShelf,
  MovementRecorder,
  GoodsSettlement,
  ShelfPlacer,
];

const RETURN_DEPENDENCIES = [
  OrderStockSync,
  OrderStockLocksAdapter,
  GoodsBookRepository,
  GoodsBackRepository,
  InventoryItemRepository,
  VendureShelf,
  MovementRecorder,
  GoodsSettlement,
  ShelfPlacer,
];

export const RETURN_STOCK_PROVIDERS: Provider[] = [
  GoodsBackRepository,
  {
    provide: ApplyReturnService,
    useFactory: (...[orders, locks, goods, back, items, shelf, movements, settlement, placer]: ReturnDependencies) =>
      new ApplyReturnService({ orders, locks, goods, back, items, shelf, movements, settlement, placer }),
    inject: RETURN_DEPENDENCIES,
  },
  {
    provide: ReverseReturnService,
    useFactory: (...[orders, locks, goods, back, items, shelf, movements, , placer]: ReturnDependencies) =>
      new ReverseReturnService({ orders, locks, goods, back, items, shelf, movements, placer }),
    inject: RETURN_DEPENDENCIES,
  },
  ReturnedStockRegistration,
];
