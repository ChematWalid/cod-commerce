import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { StockItemNotFoundError } from '../domain/errors';
import { damagedAfter } from '../domain/movement';
import type {
  BucketCounts,
  CountedPart,
  DamagedGoods,
  ItemRef,
  StockItems,
} from '../domain/ports/movement-recorder.port';
import type { StockCaller, StockItem, StockItemBook, StockVariant, StoreScope } from '../domain/ports/stock-desk.port';
import { InventoryItemEntity } from './inventory-item.entity';
import type { UnitsAtPlace } from '../domain/locations/placed-units';
import type { LastCountDates } from '../domain/locations/shelf-counts';
import { ShelfCountRepository } from './locations/shelf-count.repository';

@Injectable()
export class InventoryItemRepository implements StockItems, StockItemBook {
  private readonly items: TenantRepository<InventoryItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly shelfCounts: ShelfCountRepository,
  ) {
    this.items = repositories.for(InventoryItemEntity);
  }

  async has(scope: TenantScope, { storeId, variantId }: Pick<ItemRef, 'storeId' | 'variantId'>): Promise<boolean> {
    return (await this.items.findOne(scope, { storeId, variantId })) !== null;
  }

  async countsOf(
    scope: TenantScope,
    { storeId, variantId }: Pick<ItemRef, 'storeId' | 'variantId'>,
  ): Promise<BucketCounts | null> {
    const item = await this.items.findOne(scope, { storeId, variantId });
    if (item === null) return null;
    const perLocation = await this.shelfCounts.lastCountsOf(scope, { storeId, variantId });
    const lastShelfCounts = { everywhere: item.lastWholeCount, ...perLocation };
    return { shelf: item.shelfCounts, damaged: item.damagedCounts, lastShelfCounts, restartedAt: item.restartedAt };
  }

  async countDatesOf(scope: TenantScope, item: Pick<ItemRef, 'storeId' | 'variantId'>): Promise<LastCountDates | null> {
    const { storeId, variantId } = item;
    const counted = await this.items.findOne(scope, { storeId, variantId });
    if (counted === null) return null;
    return { everywhere: counted.lastWholeCountAt, ...(await this.shelfCounts.lastDatesOf(scope, item)) };
  }

  async counted(scope: TenantScope, item: ItemRef, part: CountedPart): Promise<void> {
    const { id, shelfCounts, damagedCounts } = await this.lockedItem(scope, item);
    if (part === 'damaged') {
      await this.items.update(scope, { id }, { damagedCounts: damagedCounts + 1 });
      return;
    }
    const count = shelfCounts + 1;
    if (part === 'every-location') {
      await this.items.update(
        scope,
        { id },
        { shelfCounts: count, lastWholeCount: count, lastWholeCountAt: new Date() },
      );
      await this.shelfCounts.forget(scope, item);
      return;
    }
    await this.items.update(scope, { id }, { shelfCounts: count });
    await this.shelfCounts.counted(scope, item, part.locationId, count);
  }

  async damagedOf(scope: TenantScope, { storeId, variantId }: ItemRef): Promise<DamagedGoods> {
    const item = await this.items.findOne(scope, { storeId, variantId });
    const mendedAt = await this.shelfCounts.mendedAt(scope, { storeId, variantId });
    return { damagedQty: item?.damagedQty ?? 0, mendedAt };
  }

  async mended(scope: TenantScope, item: ItemRef, mended: UnitsAtPlace): Promise<void> {
    await this.lockedItem(scope, item);
    await this.shelfCounts.mended(scope, item, mended);
  }

  async changeDamaged(scope: TenantScope, item: ItemRef, change: number): Promise<void> {
    const { id, damagedQty } = await this.lockedItem(scope, item);
    await this.items.update(scope, { id }, { damagedQty: damagedAfter(damagedQty, change) });
  }

  findById({ scope, storeId }: StockCaller, id: string): Promise<StockItem | null> {
    return this.items.findOne(scope, { storeId, id });
  }

  ofVariants({ scope, storeId }: StoreScope, variantIds: readonly string[]): Promise<readonly StockItem[]> {
    return this.items.find(scope, { where: { storeId, variantId: In([...variantIds]) } });
  }

  async startCounting({ scope, storeId }: StockCaller, { variantId }: StockVariant): Promise<StockItem> {
    const countedBefore = await this.items.findOne(scope, { storeId, variantId });
    if (countedBefore !== null) {
      await this.items.update(scope, { id: countedBefore.id }, { restartedAt: countedBefore.shelfCounts + 1 });
      return countedBefore;
    }
    const item = { id: this.ids.next(), variantId, damagedQty: 0, shelfCounts: 0, lowQuantity: null, unitCost: null };
    await this.items.insert(scope, { ...item, storeId });
    return item;
  }

  async change(
    { scope, storeId }: StockCaller,
    id: string,
    change: Parameters<StockItemBook['change']>[2],
  ): Promise<void> {
    await this.items.update(scope, { storeId, id }, change);
  }

  private async lockedItem(
    scope: TenantScope,
    { storeId, variantId }: Pick<ItemRef, 'storeId' | 'variantId'>,
  ): Promise<InventoryItemEntity> {
    const item = await tenantQuery(scope, this.items, 'item')
      .andWhere('item.storeId = :storeId AND item.variantId = :variantId', { storeId, variantId })
      .setLock('pessimistic_write')
      .getOne();
    if (item === null) throw new StockItemNotFoundError();
    return item;
  }
}
