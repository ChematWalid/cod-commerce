import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderReturnsReader } from '@cod/plugin-order-intake';
import { CORRECTED_STOCK_REGISTRAR, type CorrectedStockRegistrar } from '@cod/plugin-tracking';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { CorrectedStockService, type OrderInSight } from '../application/corrected-stock.service';
import type { StockedOrder } from '../domain/ports/order-stock.port';
import { GoodsBackRepository } from './goods-back.repository';
import { GoodsBookRepository } from './goods-book.repository';
import { InventoryItemRepository } from './inventory-item.repository';
import { LostPlacesRepository } from './locations/lost-places.repository';
import { MovementJournalRepository } from './movement-journal.repository';
import { namesOfGoods } from './names-of-goods';
import { VendureShelf } from './vendure-shelf';

@Injectable()
export class OrderInSightAdapter implements OrderInSight {
  constructor(
    private readonly orders: CodOrderReturnsReader,
    private readonly parcels: ParcelRepository,
  ) {}

  async namesOf(scope: TenantScope, { codOrderId, storeId }: StockedOrder) {
    const row = await this.orders.find(scope, [storeId], codOrderId, { names: true });
    return row === null ? new Map<string, string | null>() : namesOfGoods(row);
  }

  async parcelOf(scope: TenantScope, { codOrderId }: StockedOrder) {
    return (await this.parcels.ofOrders(scope, [codOrderId])).find(({ state }) => state === 'dispatched') ?? null;
  }
}

@Injectable()
export class CorrectedStockRegistration implements OnModuleInit {
  constructor(
    private readonly stock: CorrectedStockService,
    @Inject(CORRECTED_STOCK_REGISTRAR) private readonly registrar: CorrectedStockRegistrar,
  ) {}

  onModuleInit(): void {
    this.registrar.register(this.stock);
  }
}

type Dependencies = [
  OrderInSightAdapter,
  GoodsBookRepository,
  GoodsBackRepository,
  InventoryItemRepository,
  VendureShelf,
  MovementJournalRepository,
  LostPlacesRepository,
];

export const CORRECTED_STOCK_PROVIDERS: Provider[] = [
  OrderInSightAdapter,
  {
    provide: CorrectedStockService,
    useFactory: (...[orders, goods, back, items, shelf, journal, lost]: Dependencies) =>
      new CorrectedStockService({ orders, goods, back, items, shelf, journal, lost }),
    inject: [
      OrderInSightAdapter,
      GoodsBookRepository,
      GoodsBackRepository,
      InventoryItemRepository,
      VendureShelf,
      MovementJournalRepository,
      LostPlacesRepository,
    ],
  },
  CorrectedStockRegistration,
];
