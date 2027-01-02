import { ProductParcelFactsReader } from '@cod/plugin-catalog';
import { asOperationContext, BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { StoreProducts } from '../../domain/ports/store-products.port';
import { contextOf } from '../scope-context';

@Injectable()
export class StoreProductsAdapter implements StoreProducts {
  constructor(
    private readonly products: ProductParcelFactsReader,
    private readonly directory: BusinessStoreDirectory,
  ) {}

  async isInStore(scope: TenantScope, storeId: string, productId: string): Promise<boolean> {
    return (await this.products.of(scope, storeId, [productId])).has(productId);
  }

  async isInBusiness(scope: TenantScope, productId: string): Promise<boolean> {
    for (const { id } of await this.directory.storesOf(asOperationContext(contextOf(scope)), scope.businessId)) {
      if (await this.isInStore(scope, id, productId)) return true;
    }
    return false;
  }
}
