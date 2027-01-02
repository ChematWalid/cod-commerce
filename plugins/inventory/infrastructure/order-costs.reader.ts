import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { In, IsNull } from 'typeorm';
import { GoodsBackEntity } from './goods-back.entity';
import { GoodsOutEntity } from './goods-out.entity';
import { lostUnitsSql } from './profit/lost-units.sql';
import { contextOf } from './scope-context';

export interface OrderCost {
  readonly codOrderId: string;
  readonly variantId: string;
  readonly dispatchedQty: number;
  readonly restockedQty: number;
  readonly damagedQty: number;
  /** Units of the order's parcel that were lost with it; 0 while it is not lost. */
  readonly lostQty: number;
  readonly lostEndId: string | null;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
}

type LostGoods = Omit<OrderCost, 'dispatchedQty' | 'restockedQty' | 'damagedQty'>;

const LOST_SQL = `
  SELECT lost."codOrderId"::text AS "codOrderId", lost."variantId"::text AS "variantId", lost.units AS "lostQty",
    lost."lostEndId"::text AS "lostEndId", lost."isCounted", lost."unitCost"
  FROM (${lostUnitsSql({ business: '$1' })}) lost
  WHERE lost."codOrderId" = ANY($2::bigint[]) AND lost.units > 0
  ORDER BY lost."codOrderId", lost."variantId"`;

const NOTHING_LOST = { lostQty: 0, lostEndId: null } as const;
const NEVER_SENT = { dispatchedQty: 0, restockedQty: 0, damagedQty: 0 } as const;

const isOf =
  (goods: Pick<OrderCost, 'codOrderId' | 'variantId'>) =>
  ({ codOrderId, variantId }: Pick<OrderCost, 'codOrderId' | 'variantId'>): boolean =>
    codOrderId === goods.codOrderId && variantId === goods.variantId;

/** What the goods of orders cost when they left, frozen; no row or a null price is unknown. Callers check `inventory.buy-prices`. */
@Injectable()
export class OrderCostsReader {
  private readonly goodsOut: TenantRepository<GoodsOutEntity>;
  private readonly goodsBack: TenantRepository<GoodsBackEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
  ) {
    this.goodsOut = repositories.for(GoodsOutEntity);
    this.goodsBack = repositories.for(GoodsBackEntity);
  }

  async costsOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly OrderCost[]> {
    if (codOrderIds.length === 0) return [];
    const where = { codOrderId: In([...codOrderIds]) };
    const sent = await this.goodsOut.find(scope, { where, order: { codOrderId: 'ASC', variantId: 'ASC' } });
    const back = await this.goodsBack.find(scope, { where: { ...where, reversedAt: IsNull() } });
    const lost = await this.lostIn(scope, codOrderIds);
    const costs = sent.map((row) => {
      const { codOrderId, variantId, outQty, isCounted, unitCost } = row;
      const ofGoods = back.filter(isOf(row));
      return {
        ...{ codOrderId, variantId, dispatchedQty: outQty, isCounted, unitCost },
        restockedQty: ofGoods.reduce((units, { restockedQty }) => units + restockedQty, 0),
        damagedQty: ofGoods.reduce((units, { damagedQty }) => units + damagedQty, 0),
        ...(lost.find(isOf(row)) ?? NOTHING_LOST),
      };
    });
    const onlyLost = lost.filter((goods) => !sent.some(isOf(goods)));
    return [...costs, ...onlyLost.map((goods) => ({ ...NEVER_SENT, ...goods }))];
  }

  private lostIn(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly LostGoods[]> {
    return this.connection
      .getRepository(contextOf(scope), GoodsOutEntity)
      .query<LostGoods[]>(LOST_SQL, [scope.businessId, [...codOrderIds]]);
  }
}
