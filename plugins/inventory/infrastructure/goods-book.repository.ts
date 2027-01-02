import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { GoodsMove, GoodsOut } from '../domain/goods-out';
import type { GoodsBook, StockedOrder } from '../domain/ports/order-stock.port';
import { GoodsMoveEntity } from './goods-move.entity';
import { GoodsOutEntity } from './goods-out.entity';
import { PlacedMovesRepository } from './locations/placed-moves.repository';

type LoadedMove = GoodsMoveEntity & Required<Pick<GoodsMoveEntity, 'fulfilment' | 'movement'>>;

const countedIdOf = (variantId: string, { isCounted }: GoodsOut): string | null => (isCounted ? variantId : null);

@Injectable()
export class GoodsBookRepository implements GoodsBook {
  private readonly moves: TenantRepository<GoodsMoveEntity>;
  private readonly goods: TenantRepository<GoodsOutEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly placed: PlacedMovesRepository,
  ) {
    this.moves = repositories.for(GoodsMoveEntity);
    this.goods = repositories.for(GoodsOutEntity);
  }

  async movesOf(scope: TenantScope, { codOrderId, storeId }: StockedOrder): Promise<readonly GoodsMove[]> {
    const moves = (await this.moves.find(scope, {
      where: { codOrderId, storeId },
      relations: { fulfilment: true, movement: true },
      order: { movementId: 'ASC' },
    })) as LoadedMove[];
    const places = await this.placed.placesOf(
      scope,
      moves.map(({ movementId }) => movementId),
    );
    return moves.map(({ movementId, variantId, fulfilmentId, units, isCounted, isTold, ...move }) => ({
      ...{ movementId, variantId, fulfilmentId, units, isCounted, isTold },
      unitCost: move.unitCost,
      shelfCounts: move.shelfCounts,
      fulfilmentState: move.fulfilment.state,
      soldAt: move.movement.createdAt,
      places: places.get(movementId) ?? [],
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
    const countedVariantId = countedIdOf(variantId, goods);
    await this.goods.insert(scope, { ...goods, id: this.ids.next(), codOrderId, storeId, variantId, countedVariantId });
  }

  async change(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    variantId: string,
    goods: GoodsOut,
  ): Promise<void> {
    const { outQty, journalledLost, journalledLostFromShelf, lostEndId } = goods;
    const { isCounted, unitCost, parcelId, dispatchedAt } = goods;
    const countedVariantId = countedIdOf(variantId, goods);
    const change = {
      ...{ outQty, journalledLost, journalledLostFromShelf, lostEndId },
      ...{ isCounted, countedVariantId, unitCost, parcelId, dispatchedAt },
    };
    await this.goods.update(scope, { codOrderId, storeId, variantId }, change);
  }

  async markTold(scope: TenantScope, movementIds: readonly string[]): Promise<void> {
    if (movementIds.length > 0) await this.moves.update(scope, { movementId: In([...movementIds]) }, { isTold: true });
  }
}
