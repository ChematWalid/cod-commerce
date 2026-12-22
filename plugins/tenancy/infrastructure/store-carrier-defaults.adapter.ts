import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { StoreCarrierDefaults } from '../domain/ports/store-carrier-defaults.port';
import { StoreEntity } from './store.entity';
import { TenantRepositoryFactory } from './tenant-repository';

/** {@link StoreCarrierDefaults} as one conditional update, so a default changed meanwhile is left alone. */
@Injectable()
export class TenantStoreCarrierDefaults extends StoreCarrierDefaults {
  constructor(private readonly repositories: TenantRepositoryFactory) {
    super();
  }

  async clear(scope: TenantScope, carrierId: string): Promise<void> {
    await this.repositories
      .for(StoreEntity)
      .update(scope, { defaultCarrierId: carrierId }, { defaultCarrierId: null, updatedAt: new Date() });
  }
}
