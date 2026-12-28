import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import type { LocationState, StockLocation } from '../../domain/locations/stock-location';
import type { LocationLock, StoreLocations } from '../../domain/ports/locations.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { InventoryLocationEntity } from './inventory-location.entity';

const LOCKS = { share: 'pessimistic_read', update: 'pessimistic_write' } as const;

@Injectable()
export class StoreLocationsRepository implements StoreLocations {
  private readonly locations: TenantRepository<InventoryLocationEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.locations = repositories.for(InventoryLocationEntity);
  }

  ofStore({ scope, storeId }: StoreScope): Promise<readonly StockLocation[]> {
    return this.locations.find(scope, { where: { storeId }, order: { id: 'ASC' } });
  }

  async lock(store: StoreScope, mode: LocationLock): Promise<readonly StockLocation[]> {
    await tenantQuery(store.scope, this.locations, 'location')
      .andWhere('location.storeId = :storeId', { storeId: store.storeId })
      .orderBy('location.id', 'ASC')
      .setLock(LOCKS[mode])
      .getMany();
    return this.ofStore(store);
  }

  async insert({ scope, storeId }: StoreScope, location: StockLocation): Promise<void> {
    await this.locations.insert(scope, { ...location, storeId });
  }

  async change({ scope, storeId }: StoreScope, id: string, change: Partial<LocationState>): Promise<void> {
    await this.locations.update(scope, { storeId, id }, change);
  }
}
