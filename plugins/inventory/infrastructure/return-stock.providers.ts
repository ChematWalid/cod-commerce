import { type AwaitedGoods, RETURNED_STOCK_REGISTRAR, type ReturnedStockRegistrar } from '@cod/plugin-returns';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { ApplyReturnService } from '../application/apply-return.service';
import { GoodsSettlement } from '../application/goods-settlement.service';
import { ShelfPlacer } from '../application/locations/shelf-placer.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { OrderStockSync } from '../application/order-stock-sync.service';
import { PackagingFollower } from '../application/packaging/packaging-follower.service';
import { ReverseReturnService } from '../application/reverse-return.service';
import { foundUnitsOf } from '../domain/found-units';
import { GoodsBackRepository } from './goods-back.repository';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { OrderStockLocksAdapter } from './order-stock-locks.adapter';
import { VendureShelf } from './vendure-shelf';

@Injectable()
export class ReturnedStockRegistration implements OnModuleInit {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly returns: ApplyReturnService,
    private readonly reversals: ReverseReturnService,
    private readonly placer: ShelfPlacer,
    private readonly back: GoodsBackRepository,
    @Inject(RETURNED_STOCK_REGISTRAR) private readonly registrar: ReturnedStockRegistrar,
  ) {}

  onModuleInit(): void {
    this.registrar.register({
      processed: (tx, goods) => this.returns.apply(tx, goods),
      reversed: (tx, goods) => this.reversals.apply(tx, goods),
      refusalOf: (scope, storeId, locationId) => this.placer.refusalOf({ scope, storeId }, locationId),
      foundOf: (scope, goods) => this.foundOf(scope, goods),
    });
  }

  async foundOf(scope: TenantScope, { returnId, storeId, lines }: AwaitedGoods): Promise<ReadonlyMap<string, number>> {
    return foundUnitsOf(lines, await this.back.ofReturns(scope, storeId, [returnId]));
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
  PackagingFollower,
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
  PackagingFollower,
];

export const RETURN_STOCK_PROVIDERS: Provider[] = [
  GoodsBackRepository,
  {
    provide: ApplyReturnService,
    useFactory: (
      ...[orders, locks, goods, back, items, shelf, movements, settlement, placer, packaging]: ReturnDependencies
    ) => new ApplyReturnService({ orders, locks, goods, back, items, shelf, movements, settlement, placer, packaging }),
    inject: RETURN_DEPENDENCIES,
  },
  {
    provide: ReverseReturnService,
    useFactory: (...[orders, locks, goods, back, items, shelf, movements, , placer, packaging]: ReturnDependencies) =>
      new ReverseReturnService({ orders, locks, goods, back, items, shelf, movements, placer, packaging }),
    inject: RETURN_DEPENDENCIES,
  },
  ReturnedStockRegistration,
];
