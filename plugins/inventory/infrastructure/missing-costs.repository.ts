import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { type MissingCostView, reachedBuyerSql, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { SelectQueryBuilder } from 'typeorm';
import type { FilledCosts, MissingCosts, SoldVariant } from '../domain/ports/order-costs.port';
import type { StoreScope } from '../domain/ports/stock-desk.port';
import type { PageWindow } from '../domain/ports/stock-reads.port';
import { GoodsMoveEntity } from './goods-move.entity';
import { nameSql } from './names.sql';
import { contextOf } from './scope-context';

type StoredIds = Record<'variantId' | 'productId', number>;
type Totals = Record<'orders' | 'units', string>;
type RawMissingCost = Omit<MissingCostView, keyof StoredIds | keyof Totals> & StoredIds & Totals;

const ORDER_OF_MOVE = `ordered."businessId" = move."businessId" AND ordered."storeId" = move."storeId"
  AND ordered.id = move."codOrderId"`;
const FULFILMENT_OF_MOVE = 'sent.id = move."fulfilmentId"';

const CAME_BACK_IN_PARCEL = `EXISTS (
    SELECT 1 FROM goods_back goods
    JOIN return_record returned ON returned."businessId" = goods."businessId" AND returned."storeId" = goods."storeId"
      AND returned."codOrderId" = goods."codOrderId" AND returned.id = goods."returnId"
    WHERE goods."businessId" = move."businessId" AND goods."storeId" = move."storeId"
      AND goods."codOrderId" = move."codOrderId" AND goods."variantId" = move."variantId"
      AND goods."reversedAt" IS NULL AND returned."parcelId" = parcel.id)`;

const IN_A_PARCEL_LOST_KEPT_OR_BACK = `EXISTS (
  SELECT 1 FROM parcel
  WHERE parcel."businessId" = move."businessId" AND parcel."storeId" = move."storeId"
    AND parcel."codOrderId" = move."codOrderId" AND parcel."fulfilmentId" = move."fulfilmentId"
    AND parcel.state = 'dispatched'
    AND (ordered."lostAt" IS NOT NULL OR ${reachedBuyerSql('ordered')} OR ${CAME_BACK_IN_PARCEL}))`;

const LEFT_WITHOUT_COST = `move.units > 0 AND move."unitCost" IS NULL
  AND (sent.state NOT IN ('Pending', 'Cancelled') OR (sent.state = 'Cancelled' AND ${IN_A_PARCEL_LOST_KEPT_OR_BACK}))`;

const IS_COUNTED = `(item.id IS NOT NULL AND variant."trackInventory" = 'TRUE')`;

const FILL_SQL = `
  WITH filled AS (
    UPDATE goods_move move SET "unitCost" = $4::int, "costFilledAt" = $5::timestamptz
    FROM fulfillment sent, cod_order ordered
    WHERE move."businessId" = $1 AND move."storeId" = $2 AND move."variantId" = $3::int
      AND ${FULFILMENT_OF_MOVE} AND ${ORDER_OF_MOVE} AND ${LEFT_WITHOUT_COST}
    RETURNING move."codOrderId"
  )
  UPDATE goods_out goods SET "unitCost" = $4::int
  WHERE goods."businessId" = $1 AND goods."storeId" = $2 AND goods."variantId" = $3::int
    AND goods."unitCost" IS NULL AND goods."codOrderId" IN (SELECT filled."codOrderId" FROM filled)`;

@Injectable()
export class MissingCostsRepository implements MissingCosts {
  private readonly moves: TenantRepository<GoodsMoveEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
  ) {
    this.moves = repositories.for(GoodsMoveEntity);
  }

  async newestFirst(
    scope: TenantScope,
    storeIds: readonly string[],
    { after, before, limit }: PageWindow<string>,
  ): Promise<readonly MissingCostView[]> {
    const [direction, beyond] = before === undefined ? (['DESC', '<'] as const) : (['ASC', '>'] as const);
    const position = after ?? before;
    const select = this.withoutCost(scope, storeIds).orderBy('variant.id', direction).limit(limit);
    if (position !== undefined) select.andWhere(`variant.id ${beyond} :position`, { position });
    const rows = (await select.getRawMany<RawMissingCost>()).map(viewOf);
    return before === undefined ? rows : rows.reverse();
  }

  async soldIn({ scope, storeId }: StoreScope, variantId: string): Promise<SoldVariant | null> {
    const row = await this.sold(scope, [storeId])
      .andWhere('variant.id = :variantId', { variantId })
      .select(nameSql('product_variant_translation', 'variant.id'), 'name')
      .addSelect(`COUNT(DISTINCT move."codOrderId") FILTER (WHERE ${LEFT_WITHOUT_COST})`, 'orders')
      .groupBy('variant.id')
      .getRawOne<{ name: string; orders: string }>();
    return row === undefined ? null : { name: row.name, ordersWithoutCost: Number(row.orders) };
  }

  async fill({ scope, storeId }: StoreScope, { variantId, unitCost, filledAt }: FilledCosts): Promise<void> {
    await this.connection
      .getRepository(contextOf(scope), GoodsMoveEntity)
      .query(FILL_SQL, [scope.businessId, storeId, variantId, unitCost, filledAt]);
  }

  private withoutCost(scope: TenantScope, storeIds: readonly string[]): SelectQueryBuilder<GoodsMoveEntity> {
    return this.sold(scope, storeIds)
      .leftJoin(
        'inventory_item',
        'item',
        `item."businessId" = move."businessId" AND item."storeId" = move."storeId" AND item."variantId" = variant.id`,
      )
      .andWhere(LEFT_WITHOUT_COST)
      .select('move."storeId"', 'storeId')
      .addSelect('variant.id', 'variantId')
      .addSelect('variant."productId"', 'productId')
      .addSelect('variant.sku', 'sku')
      .addSelect(nameSql('product_translation', 'variant."productId"'), 'title')
      .addSelect(nameSql('product_variant_translation', 'variant.id'), 'name')
      .addSelect('COUNT(DISTINCT move."codOrderId")', 'orders')
      .addSelect('SUM(move.units)', 'units')
      .addSelect(IS_COUNTED, 'isCounted')
      .addSelect(`CASE WHEN ${IS_COUNTED} THEN item."unitCost" END`, 'price')
      .groupBy('move."storeId"')
      .addGroupBy('variant.id')
      .addGroupBy('item.id');
  }

  private sold(scope: TenantScope, storeIds: readonly string[]): SelectQueryBuilder<GoodsMoveEntity> {
    return tenantQuery(scope, this.moves, 'move')
      .innerJoin('fulfillment', 'sent', FULFILMENT_OF_MOVE)
      .innerJoin('cod_order', 'ordered', ORDER_OF_MOVE)
      .innerJoin('product_variant', 'variant', 'variant.id = move."variantId"')
      .andWhere('move."storeId" = ANY(:storeIds)', { storeIds: [...storeIds] })
      .setParameter('language', contextOf(scope).channel.defaultLanguageCode);
  }
}

const viewOf = ({ variantId, productId, orders, units, ...row }: RawMissingCost): MissingCostView => ({
  ...row,
  variantId: String(variantId),
  productId: String(productId),
  orders: Number(orders),
  units: Number(units),
});
