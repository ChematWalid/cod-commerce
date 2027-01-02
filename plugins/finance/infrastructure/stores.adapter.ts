import { asOperationContext, BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { Stores } from '../domain/ports/stores.port';
import { contextOf } from './scope-context';

/** Whether a store, archived or not, is the business's own. */
@Injectable()
export class StoresAdapter implements Stores {
  constructor(private readonly directory: BusinessStoreDirectory) {}

  async has(scope: TenantScope, storeId: string): Promise<boolean> {
    const stores = await this.directory.storesOf(asOperationContext(contextOf(scope)), scope.businessId);
    return stores.some(({ id }) => id === storeId);
  }
}
