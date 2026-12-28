import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { UnitsAt, UnitsElsewhere } from '../../domain/ports/locations.port';
import type { StoreScope, VariantPlaces } from '../../domain/ports/stock-desk.port';
import { InventoryElsewhereEntity } from './inventory-elsewhere.entity';

@Injectable()
export class UnitsElsewhereRepository implements UnitsElsewhere, VariantPlaces {
  private readonly rows: TenantRepository<InventoryElsewhereEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(InventoryElsewhereEntity);
  }

  ofVariants({ scope, storeId }: StoreScope, variantIds: readonly string[]): Promise<readonly UnitsAt[]> {
    return this.rows.find(scope, { where: { storeId, variantId: In([...variantIds]) }, order: { locationId: 'ASC' } });
  }

  async isAnyAt({ scope, storeId }: StoreScope, locationId: string): Promise<boolean> {
    return (await this.rows.findOne(scope, { storeId, locationId })) !== null;
  }

  async lockedAt({ scope, storeId }: StoreScope, variantId: string, locationId: string): Promise<number> {
    const row = await tenantQuery(scope, this.rows, 'units')
      .andWhere('units.storeId = :storeId AND units.variantId = :variantId AND units.locationId = :locationId', {
        storeId,
        variantId,
        locationId,
      })
      .setLock('pessimistic_write')
      .getOne();
    return row?.quantity ?? 0;
  }

  async set({ scope, storeId }: StoreScope, { variantId, locationId, quantity }: UnitsAt): Promise<void> {
    const at = { storeId, variantId, locationId };
    if (quantity === 0) {
      await this.rows.delete(scope, at);
      return;
    }
    const changed = await this.rows.update(scope, at, { quantity });
    if (changed === 0) await this.rows.insert(scope, { ...at, id: this.ids.next(), quantity });
  }

  async forget({ scope, storeId }: StoreScope, variantId: string): Promise<void> {
    await this.rows.delete(scope, { storeId, variantId });
  }
}
