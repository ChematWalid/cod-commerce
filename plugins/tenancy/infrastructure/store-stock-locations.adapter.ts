import type { StoreId, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { StoreNotFoundError, StoreStockLocationMissingError } from '../domain/errors';
import { StoreStockLocations } from '../domain/ports/store-stock-locations.port';
import { StoreEntity } from './store.entity';
import { TenantRepositoryFactory } from './tenant-repository';

@Injectable()
export class TenantStoreStockLocations extends StoreStockLocations {
  constructor(private readonly repositories: TenantRepositoryFactory) {
    super();
  }

  async locationOf(scope: TenantScope, storeId: StoreId): Promise<number> {
    const store = await this.repositories.for(StoreEntity).findOne(scope, { id: storeId });
    if (store === null) throw new StoreNotFoundError();
    if (store.stockLocationId === null) throw new StoreStockLocationMissingError();
    return store.stockLocationId;
  }
}
