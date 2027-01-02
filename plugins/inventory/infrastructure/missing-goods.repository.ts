import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { journalledLossOf } from '../domain/missing-units';
import type {
  MissingGoods,
  MissingGoodsBook,
  MissingSettlement,
  OpenMissingUnits,
} from '../domain/ports/missing-units.port';
import type { StoreScope } from '../domain/ports/stock-desk.port';
import { GoodsBackEntity } from './goods-back.entity';
import { stillOpenSql } from './missing-goods.sql';
import { MissingSettlementEntity } from './missing-settlement.entity';

@Injectable()
export class MissingGoodsRepository implements MissingGoodsBook, OpenMissingUnits {
  private readonly goods: TenantRepository<GoodsBackEntity>;
  private readonly settlements: TenantRepository<MissingSettlementEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.goods = repositories.for(GoodsBackEntity);
    this.settlements = repositories.for(MissingSettlementEntity);
  }

  async find({ scope, storeId }: StoreScope, id: string): Promise<MissingGoods | null> {
    const [row] = await this.goods.find(scope, {
      where: { id, storeId, reversedAt: IsNull() },
      relations: { returnRecord: true },
    });
    if (row?.returnRecord === undefined) return null;
    const { returnId, codOrderId, variantId, restockedQty, damagedQty, missingQty, writtenOffQty } = row;
    const { parcelId } = row.returnRecord;
    const settled = await this.settlements.find(scope, { where: { storeId, returnId, variantId } });
    return {
      ...{ id, storeId, returnId, codOrderId, variantId, parcelId, journalledLost: journalledLossOf(settled) },
      ...{ restockedQty, damagedQty, missingQty, writtenOffQty },
    };
  }

  async openUnitsOf({ scope, storeId }: StoreScope, variantId: string): Promise<number> {
    const open = await tenantQuery(scope, this.goods, 'goods')
      .select('COALESCE(SUM(goods."missingQty"), 0)::int', 'units')
      .andWhere('goods.storeId = :storeId AND goods.variantId = :variantId', { storeId, variantId })
      .andWhere(stillOpenSql('goods."missingQty"'))
      .getRawOne<{ readonly units: number }>();
    return open?.units ?? 0;
  }

  async settle({ scope, storeId }: StoreScope, goods: MissingGoods, settlement: MissingSettlement): Promise<void> {
    const { id, returnId, variantId, restockedQty, damagedQty, missingQty, writtenOffQty } = goods;
    await this.goods.update(scope, { id, storeId }, { restockedQty, damagedQty, missingQty, writtenOffQty });
    await this.settlements.insert(scope, { ...settlement, storeId, returnId, variantId });
  }
}
