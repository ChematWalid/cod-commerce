import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CorrectedStock, CorrectedStockRegistrar, OrderOfStock } from '../domain/ports/corrected-stock.port';

@Injectable()
export class RegisteredCorrectedStock implements CorrectedStock, CorrectedStockRegistrar {
  private stock: CorrectedStock | undefined;

  register(stock: CorrectedStock): void {
    if (this.stock !== undefined) throw new Error('What a corrected end leaves as counted is already registered');
    this.stock = stock;
  }

  async countedSince(scope: TenantScope, order: OrderOfStock) {
    return (await this.stock?.countedSince(scope, order)) ?? [];
  }

  async undoing(scope: TenantScope, storeId: string, returnIds: readonly string[]) {
    return (await this.stock?.undoing(scope, storeId, returnIds)) ?? [];
  }

  async leftAsCounted(scope: TenantScope, order: OrderOfStock) {
    return (await this.stock?.leftAsCounted(scope, order)) ?? [];
  }
}
