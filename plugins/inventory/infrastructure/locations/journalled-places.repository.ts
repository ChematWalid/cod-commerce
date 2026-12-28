import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { PlaceUnits, UnitsAtPlace } from '../../domain/locations/placed-units';
import type { JournalledPlaces, StockedOrder } from '../../domain/ports/order-stock.port';
import { GoodsOutPlaceEntity } from './goods-out-place.entity';

@Injectable()
export class JournalledPlacesRepository implements JournalledPlaces {
  private readonly rows: TenantRepository<GoodsOutPlaceEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(GoodsOutPlaceEntity);
  }

  async ofOrder(scope: TenantScope, { codOrderId, storeId }: StockedOrder): Promise<ReadonlyMap<string, PlaceUnits>> {
    const rows = await this.rows.find(scope, { where: { codOrderId, storeId }, order: { id: 'ASC' } });
    const told = new Map<string, Map<string, number>>();
    for (const { variantId, locationId, journalledNet } of rows) {
      told.set(variantId, (told.get(variantId) ?? new Map<string, number>()).set(locationId, journalledNet));
    }
    return told;
  }

  async save(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    variantId: string,
    { locationId, units: journalledNet }: UnitsAtPlace,
  ): Promise<void> {
    const at = { codOrderId, storeId, variantId, locationId };
    const changed = await this.rows.update(scope, at, { journalledNet });
    if (changed === 0) await this.rows.insert(scope, { ...at, id: this.ids.next(), journalledNet });
  }
}
