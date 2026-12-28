import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { UnitsAtPlace } from '../../domain/locations/placed-units';
import type { LostPlaces, StockedOrder } from '../../domain/ports/order-stock.port';
import { GoodsLostPlaceEntity } from './goods-lost-place.entity';

@Injectable()
export class LostPlacesRepository implements LostPlaces {
  private readonly rows: TenantRepository<GoodsLostPlaceEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(GoodsLostPlaceEntity);
  }

  of(scope: TenantScope, { codOrderId, storeId }: StockedOrder, variantId: string): Promise<readonly UnitsAtPlace[]> {
    return this.rows.find(scope, { where: { codOrderId, storeId, variantId }, order: { id: 'ASC' } });
  }

  async replace(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    variantId: string,
    places: readonly UnitsAtPlace[],
  ): Promise<void> {
    const goods = { codOrderId, storeId, variantId };
    await this.rows.delete(scope, goods);
    for (const { locationId, units } of places) {
      await this.rows.insert(scope, { ...goods, id: this.ids.next(), locationId, units });
    }
  }
}
