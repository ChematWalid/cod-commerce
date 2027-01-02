import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { CostGap, CostReach, FilledCosts, MissingCost, MissingCosts } from '../domain/ports/order-costs.port';
import type { StoreScope } from '../domain/ports/stock-desk.port';
import type { PageWindow } from '../domain/ports/stock-reads.port';
import { STOCK_LOST_REASONS } from '../domain/constants';
import { GoodsMoveEntity } from './goods-move.entity';
import { fillShelfSql } from './missing-costs/fill-shelf.sql';
import { MISSING_COUNT } from './missing-costs/gap-count.sql';
import {
  FILL_MOVES_SQL,
  FILL_UNRECORDED_SQL,
  freeInReportSql,
  LOCK_UNRECORDED_ORDERS_SQL,
  unpricedGoodsSql,
} from './missing-costs/unpriced-goods.sql';
import { nameSql } from './names.sql';
import { contextOf } from './scope-context';

const IS_COUNTED = `(item.id IS NOT NULL AND variant."trackInventory" = 'TRUE')`;

const FREE_SQL = freeInReportSql({
  business: '$1::bigint',
  from: '$6::timestamptz',
  before: '$7::timestamptz',
});

const listSql = (direction: 'ASC' | 'DESC', isOfReport: boolean): string => `
  WITH gap AS MATERIALIZED (${unpricedGoodsSql({ business: '$1::bigint', stores: '$2' })})
    ${isOfReport ? `, free AS MATERIALIZED (${FREE_SQL})` : ''}
  SELECT gap."storeId"::text AS "storeId", variant.id::text AS "variantId", variant."productId"::text AS "productId",
    variant.sku, ${nameSql('product_translation', 'variant."productId"', '$3')} AS title,
    ${nameSql('product_variant_translation', 'variant.id', '$3')} AS name,
    COUNT(DISTINCT gap."codOrderId")::int AS orders, SUM(gap.units)::int AS units, SUM(gap."lostUnits")::int AS "lostUnits",
    ${MISSING_COUNT} AS missing, ${IS_COUNTED} AS "isCounted",
    CASE WHEN ${IS_COUNTED} THEN item."unitCost" END AS price
  FROM gap
  JOIN product_variant variant ON variant.id = gap."variantId"
  LEFT JOIN inventory_item item ON item."businessId" = $1 AND item."storeId" = gap."storeId"
    AND item."variantId" = variant.id
  WHERE ($4::int IS NULL OR variant.id ${direction === 'DESC' ? '<' : '>'} $4::int)
    ${isOfReport ? 'AND (gap."storeId", gap."variantId") IN (SELECT free."storeId", free."variantId" FROM free)' : ''}
  GROUP BY gap."storeId", variant.id, item.id
  ORDER BY variant.id ${direction}
  LIMIT $5::int`;

const WAS_SOLD_OR_LOST = `EXISTS (SELECT 1 FROM goods_out sold
      WHERE sold."businessId" = $1 AND sold."storeId" = ANY($2::bigint[]) AND sold."variantId" = variant.id)
    OR EXISTS (SELECT 1 FROM inventory_movement movement WHERE movement."businessId" = $1
      AND movement."storeId" = ANY($2::bigint[]) AND movement."variantId" = variant.id AND movement.reason = ANY($5))`;

const FIND_SQL = `
  SELECT ${nameSql('product_variant_translation', 'variant.id', '$4')} AS name,
    ${MISSING_COUNT} AS missing
  FROM product_variant variant
  LEFT JOIN (${unpricedGoodsSql({ business: '$1::bigint', stores: '$2', variant: '$3' })}) gap ON TRUE
  WHERE variant.id = $3::int AND (gap."variantId" IS NOT NULL OR ${WAS_SOLD_OR_LOST})
  GROUP BY variant.id`;

@Injectable()
export class MissingCostsRepository implements MissingCosts {
  constructor(private readonly connection: TransactionalConnection) {}

  async newestFirst(
    scope: TenantScope,
    { storeIds, from, before: end }: CostReach,
    { after, before, limit }: PageWindow<string>,
  ): Promise<readonly MissingCost[]> {
    const statement = listSql(before === undefined ? 'DESC' : 'ASC', from !== undefined);
    const page = [[...storeIds], languageOf(scope), after ?? before ?? null, limit];
    const days = from === undefined ? [] : [from, end];
    const rows = await this.run<MissingCost>(scope, statement, [...page, ...days]);
    return before === undefined ? rows : [...rows].reverse();
  }

  async find({ scope, storeId }: StoreScope, variantId: string): Promise<CostGap | null> {
    const asked = [[storeId], variantId, languageOf(scope), [...STOCK_LOST_REASONS]];
    const [gap = null] = await this.run<CostGap>(scope, FIND_SQL, asked);
    return gap;
  }

  lockOrders({ scope, storeId }: StoreScope, variantId: string): Promise<unknown> {
    return this.run(scope, LOCK_UNRECORDED_ORDERS_SQL, [storeId, variantId]);
  }

  async fill({ scope, storeId }: StoreScope, { id, unitCost, filledAt }: FilledCosts): Promise<void> {
    for (const statement of [FILL_MOVES_SQL, FILL_UNRECORDED_SQL, fillShelfSql('variantId')]) {
      await this.run(scope, statement, [storeId, id, unitCost, filledAt]);
    }
  }

  private run<Row>(scope: TenantScope, statement: string, parameters: readonly unknown[]): Promise<readonly Row[]> {
    return this.connection
      .getRepository(contextOf(scope), GoodsMoveEntity)
      .query<readonly Row[]>(statement, [scope.businessId, ...parameters]);
  }
}

const languageOf = (scope: TenantScope): string => contextOf(scope).channel.defaultLanguageCode;
