import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ItemRef } from '../domain/ports/movement-recorder.port';
import { InventoryItemRepository } from './inventory-item.repository';
import { PackagingRepository } from './packaging/packaging.repository';

/** Whether the scope's business ever counted this variant or this packaging in this store, a deleted or archived one included. */
@Injectable()
export class StockItemLookup {
  constructor(
    private readonly items: InventoryItemRepository,
    private readonly packagings: PackagingRepository,
  ) {}

  has(scope: TenantScope, item: Pick<ItemRef, 'storeId' | 'variantId'>): Promise<boolean> {
    return this.items.has(scope, item);
  }

  hasPackaging(scope: TenantScope, storeId: string, packagingId: string): Promise<boolean> {
    return this.packagings.has({ scope, storeId }, packagingId);
  }
}
