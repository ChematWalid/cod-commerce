import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type { StockedOrder } from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook, GoodsBackOfOrder } from '../domain/ports/return-stock.port';
import { GoodsBackEntity } from './goods-back.entity';
import { GoodsBackPlaceEntity } from './locations/goods-back-place.entity';

const movedBy = (row: GoodsBackEntity): Omit<GoodsBackOfOrder, 'shelfPlaces'> => {
  const { returnId, codOrderId, variantId, restockedQty, damagedQty, missingQty, missingSince, writtenOffQty } = row;
  const { shelfMoved, damagedMoved, shelfCounts, damagedCounts } = row;
  return {
    ...{ returnId, codOrderId, variantId, restockedQty, damagedQty, missingQty, missingSince, writtenOffQty },
    ...{ shelfMoved, damagedMoved, shelfCounts, damagedCounts },
  };
};

@Injectable()
export class GoodsBackRepository implements GoodsBackBook {
  private readonly goods: TenantRepository<GoodsBackEntity>;
  private readonly places: TenantRepository<GoodsBackPlaceEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.goods = repositories.for(GoodsBackEntity);
    this.places = repositories.for(GoodsBackPlaceEntity);
  }

  async ofOrder(scope: TenantScope, { codOrderId, storeId }: StockedOrder): Promise<readonly GoodsBack[]> {
    return this.placed(scope, await this.goods.find(scope, { where: { codOrderId, storeId, reversedAt: IsNull() } }));
  }

  async ofReturns(
    scope: TenantScope,
    storeId: string,
    returnIds: readonly string[],
  ): Promise<readonly GoodsBackOfOrder[]> {
    const where = { storeId, returnId: In([...returnIds]), reversedAt: IsNull() };
    return this.placed(scope, await this.goods.find(scope, { where }));
  }

  private async placed(scope: TenantScope, goods: readonly GoodsBackEntity[]): Promise<readonly GoodsBackOfOrder[]> {
    if (goods.length === 0) return [];
    const returnIds = goods.map(({ returnId }) => returnId);
    const places = await this.places.find(scope, { where: { returnId: In(returnIds) }, order: { id: 'ASC' } });
    return goods.map((row) => ({
      ...movedBy(row),
      shelfPlaces: places
        .filter(({ returnId, variantId }) => returnId === row.returnId && variantId === row.variantId)
        .map(({ locationId, shelfMoved: units }) => ({ locationId, units })),
    }));
  }

  async reverse(scope: TenantScope, { codOrderId, storeId }: StockedOrder, returnId: string, at: Date): Promise<void> {
    await this.goods.update(scope, { codOrderId, storeId, returnId, reversedAt: IsNull() }, { reversedAt: at });
  }

  async add(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    { shelfPlaces, ...goods }: GoodsBack,
  ): Promise<void> {
    await this.goods.insert(scope, { ...goods, id: this.ids.next(), codOrderId, storeId });
    const { returnId, variantId } = goods;
    for (const { locationId, units: shelfMoved } of shelfPlaces) {
      await this.places.insert(scope, { id: this.ids.next(), storeId, returnId, variantId, locationId, shelfMoved });
    }
  }
}
