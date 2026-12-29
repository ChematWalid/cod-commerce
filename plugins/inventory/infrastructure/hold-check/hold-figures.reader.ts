import { isCountedSql } from '@cod/plugin-catalog';
import { HELD_UNITS_SQL, SOLD_UNITS_SQL } from '@cod/plugin-order-intake';
import { UNFINISHED_ORDER_STATES } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { CheckedStore, HoldFigures } from '../../domain/hold-check';

const STORES_SQL = `
  SELECT shop."businessId"::text AS "businessId", shop.id::text AS "storeId"
  FROM store shop
  WHERE shop.id > $1::bigint AND EXISTS (
    SELECT 1 FROM inventory_item item WHERE item."businessId" = shop."businessId" AND item."storeId" = shop.id)
  ORDER BY shop.id LIMIT $2`;

const HOLD_FIGURES_SQL = `
  WITH owed AS (
    SELECT line."productVariantId" AS "variantId",
      sum(LEAST(GREATEST(moved.held, 0), GREATEST(line.quantity - moved.sold, 0)))::int AS units
    FROM cod_order o
    JOIN order_line line ON line."orderId" = o."orderId"
    CROSS JOIN LATERAL (
      SELECT ${HELD_UNITS_SQL} AS held, ${SOLD_UNITS_SQL} AS sold FROM stock_movement WHERE "orderLineId" = line.id
    ) moved
    WHERE o."businessId" = $1 AND o."storeId" = $2 AND o.status = ANY($3::text[])
    GROUP BY line."productVariantId"
  )
  SELECT variant.id::text AS "variantId", stock.allocated, COALESCE(owed.units, 0) AS owed
  FROM inventory_item item
  JOIN product_variant variant ON variant.id = item."variantId" AND ${isCountedSql('variant')}
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(level."stockAllocated"), 0)::int AS allocated
    FROM stock_level level WHERE level."productVariantId" = variant.id
  ) stock
  LEFT JOIN owed ON owed."variantId" = variant.id
  WHERE item."businessId" = $1 AND item."storeId" = $2 AND (stock.allocated <> 0 OR owed.units <> 0)
  ORDER BY variant.id`;

export const holdFiguresQuery = ({ businessId, storeId }: CheckedStore): [string, unknown[]] => [
  HOLD_FIGURES_SQL,
  [businessId, storeId, UNFINISHED_ORDER_STATES],
];

@Injectable()
export class HoldFiguresReader {
  constructor(private readonly connection: TransactionalConnection) {}

  storesAfter(afterId: string, limit: number): Promise<readonly CheckedStore[]> {
    return this.connection.rawConnection.query<CheckedStore[]>(STORES_SQL, [afterId, limit]);
  }

  figuresOf(store: CheckedStore): Promise<readonly HoldFigures[]> {
    return this.connection.rawConnection.query<HoldFigures[]>(...holdFiguresQuery(store));
  }
}
