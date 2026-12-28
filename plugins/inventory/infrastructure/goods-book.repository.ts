import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { GoodsMove, GoodsOut } from '../domain/goods-out';
import type { GoodsBook, StockedOrder } from '../domain/ports/order-stock.port';
import { GoodsMoveEntity } from './goods-move.entity';
import { GoodsOutEntity } from './goods-out.entity';

@Injectable()
export class GoodsBookRepository implements GoodsBook {
  private readonly moves: TenantRepository<GoodsMoveEntity>;
  private readonly goods: TenantRepository<GoodsOutEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.moves = repositories.for(GoodsMoveEntity);
    this.goods = repositories.for(GoodsOutEntity);
  }

  async movesOf(scope: TenantScope, { codOrderId, storeId }: StockedOrder): Promise<readonly GoodsMove[]> {
    const moves = await tenantQuery(scope, this.moves, 'move')
      .leftJoinAndSelect('move.fulfilment', 'fulfilment')
      .andWhere('move.storeId = :storeId AND move.codOrderId = :codOrderId', { storeId, codOrderId })
      .orderBy('move.movementId', 'ASC')
      .getMany();
    return moves.map(({ variantId, units, isCounted, unitCost, fulfilment }) => ({
      variantId,
      units,
      isCounted,
      unitCost,
      fulfilmentState: fulfilment?.state ?? null,
    }));
  }

  async outOf(scope: TenantScope, { codOrderId, storeId }: StockedOrder): Promise<ReadonlyMap<string, GoodsOut>> {
    const rows = await this.goods.find(scope, { where: { codOrderId, storeId } });
    return new Map(rows.map((row) => [row.variantId, row]));
  }

  async start(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    variantId: string,
    goods: GoodsOut,
  ): Promise<void> {
    await this.goods.insert(scope, { ...goods, id: this.ids.next(), codOrderId, storeId, variantId });
  }

  async change(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    variantId: string,
    { outQty, journalledNet, isCounted, unitCost, parcelId, dispatchedAt }: GoodsOut,
  ): Promise<void> {
    const change = { outQty, journalledNet, isCounted, unitCost, parcelId, dispatchedAt };
    await this.goods.update(scope, { codOrderId, storeId, variantId }, change);
  }
}
