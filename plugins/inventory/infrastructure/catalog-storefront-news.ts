import { CatalogProductNews } from '@cod/plugin-catalog';
import { type TenantScope, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { StorefrontNews } from '../domain/ports/movement-recorder.port';
import { contextOf } from './scope-context';

@Injectable()
export class CatalogStorefrontNews implements StorefrontNews {
  constructor(private readonly catalog: CatalogProductNews) {}

  changed(scope: TenantScope, storeId: string, productId: string): Promise<void> {
    const store = { businessId: scope.businessId, storeId: toStoreId(storeId) };
    return this.catalog.productChanged(contextOf(scope), store, productId);
  }
}
