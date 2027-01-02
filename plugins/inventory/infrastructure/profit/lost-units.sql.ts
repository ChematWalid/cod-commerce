import type { ProfitParameters } from '@cod/shared';

const ofOrder = (table: string): string =>
  `${table}."businessId" = o."businessId" AND ${table}."storeId" = o."storeId" AND ${table}."codOrderId" = o.id`;

const HELD_BY_PARCEL_SQL = `
      SELECT move."variantId", SUM(move.units) AS units, bool_or(move."isCounted") AS "isCounted",
        (array_agg(move."unitCost" ORDER BY move."movementId" DESC))[1] AS "unitCost"
      FROM goods_move move
      WHERE ${ofOrder('move')} AND move."fulfilmentId" = parcel."fulfilmentId" AND move.units > 0
      GROUP BY move."variantId"
      UNION ALL
      SELECT dispatched."variantId", dispatched."outQty", dispatched."isCounted", dispatched."unitCost"
      FROM goods_out dispatched
      WHERE ${ofOrder('dispatched')} AND dispatched."outQty" > 0 AND (parcel."fulfilmentId" IS NULL
        OR NOT EXISTS (SELECT 1 FROM goods_move move WHERE ${ofOrder('move')} AND move.units > 0))`;

const BROUGHT_BACK_SQL = `
      SELECT COALESCE(SUM(goods."restockedQty" + goods."damagedQty" + goods."writtenOffQty"), 0) AS units
      FROM goods_back goods
      JOIN return_record returned ON ${ofOrder('returned')} AND returned.id = goods."returnId"
        AND returned.state = 'processed'
      WHERE ${ofOrder('goods')} AND goods."variantId" = held."variantId"`;

/** What each parcel that is lost held and no return brought back, by order and variant, at the price it left with; a lost order whose goods are on no record gives one row of 0 units without a variant (D6439). */
export const lostUnitsSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  SELECT o."storeId", o.id AS "codOrderId", held."variantId", o."lostAt", o."endId" AS "lostEndId", held."isCounted",
    COALESCE(sent."unitCost", held."unitCost") AS "unitCost", (COALESCE(held.units, 0) - back.units)::int AS units
  FROM cod_order o
  LEFT JOIN parcel ON ${ofOrder('parcel')} AND parcel.state = 'dispatched'
  LEFT JOIN LATERAL (${HELD_BY_PARCEL_SQL}) held ON TRUE
  CROSS JOIN LATERAL (${BROUGHT_BACK_SQL}) back
  LEFT JOIN goods_out sent ON ${ofOrder('sent')} AND sent."variantId" = held."variantId"
  WHERE o."businessId" = ${business} AND o."lostAt" IS NOT NULL AND (held."variantId" IS NULL OR held.units > back.units)`;
