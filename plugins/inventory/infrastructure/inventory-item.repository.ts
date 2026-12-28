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
import type { ItemRef, StockItems } from '../domain/ports/movement-recorder.port';
import type { StockCaller, StockItem, StockItemBook, StockVariant } from '../domain/ports/stock-desk.port';
import { InventoryItemEntity } from './inventory-item.entity';

@Injectable()
export class InventoryItemRepository implements StockItems, StockItemBook {
  private readonly items: TenantRepository<InventoryItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.items = repositories.for(InventoryItemEntity);
  }

  async has(scope: TenantScope, { storeId, variantId }: ItemRef): Promise<boolean> {
    return (await this.items.findOne(scope, { storeId, variantId })) !== null;
  }

  async damagedOf(scope: TenantScope, { storeId, variantId }: ItemRef): Promise<number> {
    return (await this.items.findOne(scope, { storeId, variantId }))?.damagedQty ?? 0;
  }

  async changeDamaged(scope: TenantScope, { storeId, variantId }: ItemRef, change: number): Promise<void> {
    const item = await tenantQuery(scope, this.items, 'item')
      .andWhere('item.storeId = :storeId AND item.variantId = :variantId', { storeId, variantId })
      .setLock('pessimistic_write')
      .getOne();
    if (item === null) throw new StockItemNotFoundError();
    await this.items.update(scope, { id: item.id }, { damagedQty: damagedAfter(item.damagedQty, change) });
  }

  findById({ scope, storeId }: StockCaller, id: string): Promise<StockItem | null> {
    return this.items.findOne(scope, { storeId, id });
  }

  ofVariants({ scope, storeId }: StockCaller, variantIds: readonly string[]): Promise<readonly StockItem[]> {
    return this.items.find(scope, { where: { storeId, variantId: In([...variantIds]) } });
  }

  async startCounting({ scope, storeId }: StockCaller, { variantId }: StockVariant): Promise<StockItem> {
    const countedBefore = await this.items.findOne(scope, { storeId, variantId });
    if (countedBefore !== null) return countedBefore;
    const item = { id: this.ids.next(), variantId, damagedQty: 0, lowQuantity: null, unitCost: null };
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
}
