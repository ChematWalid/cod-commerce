import { COD_ORDER_STATES, FINISHED_ORDER_STATES } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';

export interface PackUnitsMismatch {
  readonly businessId: string;
  readonly storeId: string;
  readonly codOrderId: string;
}

const OPEN_STATES = COD_ORDER_STATES.filter((state) => !FINISHED_ORDER_STATES.includes(state));

const STORES_SQL = `SELECT id::text AS id FROM store WHERE id > $1::bigint ORDER BY id LIMIT $2`;

export const PACK_UNITS_MISMATCH_SQL = `
  WITH open_order AS (
    SELECT o.id, o."businessId", o."storeId", o."orderId"
    FROM store shop
    JOIN cod_order o ON o."businessId" = shop."businessId" AND o."storeId" = shop.id AND o.status = ANY($2::text[])
    WHERE shop.id = ANY($1::bigint[])
  ), recorded AS (
    SELECT o.id, packed."variantId"::bigint AS "variantId", sum(packed.quantity) AS units
    FROM open_order o
    JOIN cod_order_item item ON item."businessId" = o."businessId" AND item."storeId" = o."storeId"
      AND item."codOrderId" = o.id
    JOIN cod_order_item_component packed ON packed."businessId" = item."businessId"
      AND packed."storeId" = item."storeId" AND packed."itemId" = item.id
    GROUP BY o.id, packed."variantId"
  ), held AS (
    SELECT o.id, line."productVariantId"::bigint AS "variantId", sum(line.quantity) AS units
    FROM open_order o
    JOIN order_line line ON line."orderId" = o."orderId" AND line."customFieldsIspackcontent" AND line.quantity > 0
    GROUP BY o.id, line."productVariantId"
  )
  SELECT o."businessId"::text AS "businessId", o."storeId"::text AS "storeId", o.id::text AS "codOrderId"
  FROM open_order o
  WHERE o.id IN (
    SELECT id FROM recorded FULL JOIN held USING (id, "variantId") WHERE recorded.units IS DISTINCT FROM held.units)
  ORDER BY o.id`;

export const packUnitsQuery = (storeIds: readonly string[]): [string, unknown[]] => [
  PACK_UNITS_MISMATCH_SQL,
  [storeIds, OPEN_STATES],
];

@Injectable()
export class PackUnitsReader {
  constructor(private readonly connection: TransactionalConnection) {}

  async storesAfter(afterId: string, limit: number): Promise<readonly string[]> {
    const rows = await this.connection.rawConnection.query<{ id: string }[]>(STORES_SQL, [afterId, limit]);
    return rows.map(({ id }) => id);
  }

  mismatchesIn(storeIds: readonly string[]): Promise<readonly PackUnitsMismatch[]> {
    return this.connection.rawConnection.query<PackUnitsMismatch[]>(...packUnitsQuery(storeIds));
  }
}
