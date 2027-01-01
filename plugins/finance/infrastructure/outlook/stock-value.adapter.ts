import { InventoryTotalsReader } from '@cod/plugin-inventory';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { StockValue, ValuedStock } from '../../domain/ports/stock-value.port';

@Injectable()
export class StockValueAdapter implements StockValue {
  constructor(private readonly totals: InventoryTotalsReader) {}

  async inStock(scope: TenantScope): Promise<ValuedStock> {
    return (await this.totals.totalsOf(scope)).onShelf;
  }
}
