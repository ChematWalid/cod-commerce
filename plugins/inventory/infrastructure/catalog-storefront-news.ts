import { CatalogProductNews } from '@cod/plugin-catalog';
import { type TenantScope, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { StorefrontNews, VariantStockChange } from '../domain/ports/movement-recorder.port';
import { contextOf } from './scope-context';
import { SoldOutSignals } from './sold-out.signals';

const storeOf = ({ businessId }: TenantScope, storeId: string) => ({ businessId, storeId: toStoreId(storeId) });

@Injectable()
export class CatalogStorefrontNews implements StorefrontNews {
  constructor(
    private readonly catalog: CatalogProductNews,
    private readonly signals: SoldOutSignals,
  ) {}

  changed(scope: TenantScope, storeId: string, productId: string): Promise<void> {
    return this.catalog.productChanged(contextOf(scope), storeOf(scope, storeId), productId);
  }

  async stockChanged(scope: TenantScope, storeId: string, changes: readonly VariantStockChange[]): Promise<void> {
    await this.signals.stockChanged(scope, changes);
    await this.catalog.stockChanged(contextOf(scope), storeOf(scope, storeId), changes);
  }
}
