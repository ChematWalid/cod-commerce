import { CatalogProductNews } from '@cod/plugin-catalog';
import { type TenantScope, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { StorefrontNews, VariantStockChange } from '../domain/ports/movement-recorder.port';
import { contextOf } from './scope-context';

const storeOf = ({ businessId }: TenantScope, storeId: string) => ({ businessId, storeId: toStoreId(storeId) });

@Injectable()
export class CatalogStorefrontNews implements StorefrontNews {
  constructor(private readonly catalog: CatalogProductNews) {}

  changed(scope: TenantScope, storeId: string, productId: string): Promise<void> {
    return this.catalog.productChanged(contextOf(scope), storeOf(scope, storeId), productId);
  }

  stockChanged(scope: TenantScope, storeId: string, changes: readonly VariantStockChange[]): Promise<void> {
    return this.catalog.stockChanged(contextOf(scope), storeOf(scope, storeId), changes);
  }
}
