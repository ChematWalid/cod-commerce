import { type Snowflake, type StoreId, type TenantScope, toSnowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { StoreCarrierDefaults } from '../domain/ports/store-carrier-defaults.port';
import { StoreEntity } from './store.entity';
import { TenantRepositoryFactory } from './tenant-repository';

/**
 * {@link StoreCarrierDefaults} on the store's row. The clear is one conditional update, so a default changed meanwhile
 * is left alone.
 */
@Injectable()
export class TenantStoreCarrierDefaults extends StoreCarrierDefaults {
  constructor(private readonly repositories: TenantRepositoryFactory) {
    super();
  }

  async defaultOf(scope: TenantScope, storeId: StoreId): Promise<Snowflake | null> {
    const store = await this.repositories.for(StoreEntity).findOne(scope, { id: storeId });
    return store === null || store.defaultCarrierId === null ? null : toSnowflake(store.defaultCarrierId);
  }

  async clear(scope: TenantScope, carrierId: string): Promise<void> {
    await this.repositories
      .for(StoreEntity)
      .update(scope, { defaultCarrierId: carrierId }, { defaultCarrierId: null, updatedAt: new Date() });
  }
}
