import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ItemRef } from '../domain/ports/movement-recorder.port';
import { InventoryItemRepository } from './inventory-item.repository';

/** Whether the scope's business ever had an inventory item for this variant in this store, a deleted variant included. */
@Injectable()
export class StockItemLookup {
  constructor(private readonly items: InventoryItemRepository) {}

  has(scope: TenantScope, item: Pick<ItemRef, 'storeId' | 'variantId'>): Promise<boolean> {
    return this.items.has(scope, item);
  }
}
