import { StockItemLookup } from '@cod/plugin-inventory';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { StockItems } from '../domain/ports/stock-items.port';

@Injectable()
export class StockItemsAdapter implements StockItems {
  constructor(private readonly items: StockItemLookup) {}

  async has(
    scope: TenantScope,
    storeId: string,
    { itemType, itemId }: Parameters<StockItems['has']>[2],
  ): Promise<boolean> {
    return itemType === 'variant' && (await this.items.has(scope, { storeId, variantId: itemId }));
  }
}
