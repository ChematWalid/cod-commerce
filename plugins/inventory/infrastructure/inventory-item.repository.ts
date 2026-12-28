import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { StockItemNotFoundError } from '../domain/errors';
import { damagedAfter } from '../domain/movement';
import type { ItemRef, StockItems } from '../domain/ports/movement-recorder.port';
import { InventoryItemEntity } from './inventory-item.entity';

@Injectable()
export class InventoryItemRepository implements StockItems {
  private readonly items: TenantRepository<InventoryItemEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.items = repositories.for(InventoryItemEntity);
  }

  async productIdOf(scope: TenantScope, { storeId, variantId }: ItemRef): Promise<string | null> {
    const item = await this.items.findOne(scope, { storeId, variantId });
    return item?.productId ?? null;
  }

  async changeDamaged(scope: TenantScope, { storeId, variantId }: ItemRef, change: number): Promise<void> {
    const item = await tenantQuery(scope, this.items, 'item')
      .andWhere('item.storeId = :storeId AND item.variantId = :variantId', { storeId, variantId })
      .setLock('pessimistic_write')
      .getOne();
    if (item === null) throw new StockItemNotFoundError();
    await this.items.update(scope, { id: item.id }, { damagedQty: damagedAfter(item.damagedQty, change) });
  }
}
