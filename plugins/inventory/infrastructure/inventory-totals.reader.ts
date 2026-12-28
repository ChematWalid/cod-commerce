import { type TenantEntity, type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { GoodsFacts, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { StockLevel } from '@vendure/core';
import type { SelectQueryBuilder } from 'typeorm';
import { atCarrierOf, type SentGoods } from '../domain/at-carrier';
import { type InventoryTotals, type PricedUnits, totalOf } from '../domain/inventory-totals';
import { GoodsBackEntity } from './goods-back.entity';
import { GoodsOutEntity } from './goods-out.entity';
import { InventoryItemEntity } from './inventory-item.entity';

type Summed<T> = { readonly [K in keyof T]: string };
type GoodsUnits = Omit<SentGoods, keyof GoodsFacts | 'isCounted'>;
interface GoodsGroup extends GoodsFacts, Partial<Summed<GoodsUnits>> {
  readonly isCounted: boolean;
  readonly unitCost: number | null;
}

const NO_UNITS: Summed<GoodsUnits> = {
  outQty: '0',
  lostQty: '0',
  restockedQty: '0',
  damagedQty: '0',
  writtenOffQty: '0',
  missingInParcelQty: '0',
};

const atCarrierIn = (group: GoodsGroup): PricedUnits => {
  const units = { ...NO_UNITS, ...group };
  const { status, deliveredAt, returnedAt, isCounted, unitCost } = group;
  return {
    unitCost,
    units: atCarrierOf({
      ...{ status, deliveredAt, returnedAt, isCounted },
      outQty: Number(units.outQty),
      lostQty: Number(units.lostQty),
      restockedQty: Number(units.restockedQty),
      damagedQty: Number(units.damagedQty),
      writtenOffQty: Number(units.writtenOffQty),
      missingInParcelQty: Number(units.missingInParcelQty),
    }),
  };
};

const groupedByGoods = <T extends TenantEntity>(query: SelectQueryBuilder<T>): SelectQueryBuilder<T> =>
  query
    .addSelect('o.status', 'status')
    .addSelect('MAX(o.deliveredAt)', 'deliveredAt')
    .addSelect('MAX(o.returnedAt)', 'returnedAt')
    .addSelect('goods.isCounted', 'isCounted')
    .addSelect('goods.unitCost', 'unitCost')
    .groupBy('o.status')
    .addGroupBy('(o.deliveredAt IS NULL)')
    .addGroupBy('(o.returnedAt IS NULL)')
    .addGroupBy('goods.isCounted')
    .addGroupBy('goods.unitCost');

/** Counted units and their value at buy price, over the stores named or the whole business; callers check `inventory.stock.view` and `inventory.buy-prices` on every store counted. */
@Injectable()
export class InventoryTotalsReader {
  private readonly items: TenantRepository<InventoryItemEntity>;
  private readonly goodsOut: TenantRepository<GoodsOutEntity>;
  private readonly goodsBack: TenantRepository<GoodsBackEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.items = repositories.for(InventoryItemEntity);
    this.goodsOut = repositories.for(GoodsOutEntity);
    this.goodsBack = repositories.for(GoodsBackEntity);
  }

  async totalsOf(scope: TenantScope, storeIds?: readonly string[]): Promise<InventoryTotals> {
    const shelf = await this.shelfGroups(scope, storeIds);
    const goods = [...(await this.sentGroups(scope, storeIds)), ...(await this.backGroups(scope, storeIds))];
    return {
      sellable: totalOf(shelf.map(({ unitCost, sellable }) => ({ unitCost, units: Number(sellable) }))),
      atCarrier: totalOf(goods.map(atCarrierIn)),
      damaged: totalOf(shelf.map(({ unitCost, damaged }) => ({ unitCost, units: Number(damaged) }))),
    };
  }

  private shelfGroups(scope: TenantScope, storeIds?: readonly string[]) {
    return this.inStores(tenantQuery(scope, this.items, 'item'), storeIds)
      .innerJoin('item.variant', 'variant', `variant.trackInventory = 'TRUE' AND variant.deletedAt IS NULL`)
      .innerJoin(StockLevel, 'level', 'level.productVariantId = item.variantId')
      .select('item.unitCost', 'unitCost')
      .addSelect('SUM(GREATEST(0, level.stockOnHand - level.stockAllocated))', 'sellable')
      .addSelect('SUM(item.damagedQty)', 'damaged')
      .groupBy('item.unitCost')
      .getRawMany<{ unitCost: number | null; sellable: string; damaged: string }>();
  }

  private sentGroups(scope: TenantScope, storeIds?: readonly string[]): Promise<GoodsGroup[]> {
    const goods = this.inStores(tenantQuery(scope, this.goodsOut, 'goods'), storeIds)
      .innerJoin('goods.order', 'o')
      .select('SUM(goods.outQty)', 'outQty')
      .addSelect('SUM(goods.journalledLost)', 'lostQty');
    return groupedByGoods(goods).getRawMany<GoodsGroup>();
  }

  private backGroups(scope: TenantScope, storeIds?: readonly string[]): Promise<GoodsGroup[]> {
    const back = this.inStores(tenantQuery(scope, this.goodsBack, 'back'), storeIds)
      .innerJoin('back.goodsOut', 'goods')
      .innerJoin('goods.order', 'o')
      .innerJoin('back.returnRecord', 'heard')
      .select('SUM(back.restockedQty)', 'restockedQty')
      .addSelect('SUM(back.damagedQty)', 'damagedQty')
      .addSelect('SUM(back.writtenOffQty)', 'writtenOffQty')
      .addSelect('SUM(CASE WHEN heard.parcelId IS NULL THEN 0 ELSE back.missingQty END)', 'missingInParcelQty');
    return groupedByGoods(back).getRawMany<GoodsGroup>();
  }

  private inStores<T extends TenantEntity>(
    query: SelectQueryBuilder<T>,
    storeIds?: readonly string[],
  ): SelectQueryBuilder<T> {
    if (storeIds === undefined) return query;
    return query.andWhere(`${query.alias}.storeId = ANY(:storeIds)`, { storeIds: [...storeIds] });
  }
}
