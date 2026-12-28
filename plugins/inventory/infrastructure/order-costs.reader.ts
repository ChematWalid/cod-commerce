import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { GoodsBackEntity } from './goods-back.entity';
import { GoodsOutEntity } from './goods-out.entity';

export interface OrderCost {
  readonly codOrderId: string;
  readonly variantId: string;
  readonly dispatchedQty: number;
  readonly restockedQty: number;
  readonly damagedQty: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
}

/** What the goods of orders cost when they left, frozen; no row or a null price is unknown. Callers check `inventory.buy-prices`. */
@Injectable()
export class OrderCostsReader {
  private readonly goodsOut: TenantRepository<GoodsOutEntity>;
  private readonly goodsBack: TenantRepository<GoodsBackEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.goodsOut = repositories.for(GoodsOutEntity);
    this.goodsBack = repositories.for(GoodsBackEntity);
  }

  async costsOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly OrderCost[]> {
    if (codOrderIds.length === 0) return [];
    const where = { codOrderId: In([...codOrderIds]) };
    const sent = await this.goodsOut.find(scope, { where, order: { codOrderId: 'ASC', variantId: 'ASC' } });
    const back = await this.goodsBack.find(scope, { where: { ...where, reversedAt: IsNull() } });
    return sent.map(({ codOrderId, variantId, outQty, isCounted, unitCost }) => {
      const ofGoods = back.filter((row) => row.codOrderId === codOrderId && row.variantId === variantId);
      return {
        codOrderId,
        variantId,
        dispatchedQty: outQty,
        restockedQty: ofGoods.reduce((units, { restockedQty }) => units + restockedQty, 0),
        damagedQty: ofGoods.reduce((units, { damagedQty }) => units + damagedQty, 0),
        isCounted,
        unitCost,
      };
    });
  }
}
