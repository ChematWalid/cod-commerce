import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import type { Packaging } from '../../domain/packaging/packaging';
import type { Packagings } from '../../domain/ports/packaging.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { PackagingEntity } from './packaging.entity';

@Injectable()
export class PackagingRepository implements Packagings {
  private readonly packagings: TenantRepository<PackagingEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.packagings = repositories.for(PackagingEntity);
  }

  ofStore({ scope, storeId }: StoreScope): Promise<readonly Packaging[]> {
    return this.packagings.find(scope, { where: { storeId }, order: { id: 'ASC' } });
  }

  async has({ scope, storeId }: StoreScope, id: string): Promise<boolean> {
    return (await this.packagings.findOne(scope, { storeId, id })) !== null;
  }

  lock({ scope, storeId }: StoreScope, packagingIds: readonly string[]): Promise<readonly Packaging[]> {
    return tenantQuery(scope, this.packagings, 'packaging')
      .andWhere('packaging.storeId = :storeId AND packaging.id = ANY(:ids)', { storeId, ids: [...packagingIds] })
      .orderBy('packaging.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
  }

  async insert({ scope, storeId }: StoreScope, packaging: Packaging): Promise<void> {
    await this.packagings.insert(scope, { ...packaging, storeId });
  }

  async change({ scope, storeId }: StoreScope, id: string, change: Parameters<Packagings['change']>[2]): Promise<void> {
    await this.packagings.update(scope, { storeId, id }, change);
  }
}
