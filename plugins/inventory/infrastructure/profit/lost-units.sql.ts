import type { ProfitParameters } from '@cod/shared';
import { pricedUnitsSql } from './priced-units.sql';

type OfBusiness = Pick<ProfitParameters, 'business'>;

const ofOrder = (table: string, { order = 'o.id', owner = 'o' } = {}): string =>
  `${table}."businessId" = ${owner}."businessId" AND ${table}."storeId" = ${owner}."storeId" AND ${table}."codOrderId" = ${order}`;
const ofHeld = (table: string): string => ofOrder(table, { order: 'held."codOrderId"', owner: 'held' });

const HAS_MOVES = `EXISTS (SELECT 1 FROM goods_move move WHERE ${ofOrder('move')} AND move.units > 0)`;
const LOST_ORDER = 'o."businessId", o."storeId", o.id AS "codOrderId", o."lostAt", o."endId" AS "lostEndId"';
const isLostIn = (business: string): string => `o."businessId" = ${business} AND o."lostAt" IS NOT NULL`;

const IN_PARCEL_SQL = `
        SELECT move."variantId", SUM(move.units) AS units, bool_or(move."isCounted") AS "isCounted",
          (array_agg(move."unitCost" ORDER BY move."movementId" DESC))[1] AS "unitCost"
        FROM goods_move move
        WHERE ${ofOrder('move')} AND move."fulfilmentId" = parcel."fulfilmentId" AND move.units > 0
        GROUP BY move."variantId"
        UNION ALL
        SELECT dispatched."variantId", dispatched."outQty", dispatched."isCounted", dispatched."unitCost"
        FROM goods_out dispatched
        WHERE ${ofOrder('dispatched')} AND dispatched."outQty" > 0 AND parcel."fulfilmentId" IS NULL`;

const recordedSql = ({ business }: OfBusiness): string => `
    SELECT ${LOST_ORDER}, packed."variantId", packed."isCounted", COALESCE(sent."unitCost", packed."unitCost") AS "unitCost",
      packed.units
    FROM cod_order o
    LEFT JOIN parcel ON ${ofOrder('parcel')} AND parcel.state = 'dispatched'
    LEFT JOIN LATERAL (${IN_PARCEL_SQL}) packed ON TRUE
    LEFT JOIN goods_out sent ON ${ofOrder('sent')} AND sent."variantId" = packed."variantId"
    WHERE ${isLostIn(business)} AND ${HAS_MOVES}`;

const unrecordedSql = ({ business }: OfBusiness): string => `
    SELECT ${LOST_ORDER}, unit."variantId", bool_or(unit."isCounted"), MIN(unit."unitCost"), SUM(unit."orderedUnits")
    FROM cod_order o
    LEFT JOIN (${pricedUnitsSql({ business })}) unit ON unit."storeId" = o."storeId" AND unit."codOrderId" = o.id
    WHERE ${isLostIn(business)} AND NOT ${HAS_MOVES}
    GROUP BY o."businessId", o."storeId", o.id, o."lostAt", o."endId", unit."variantId"`;

const BROUGHT_BACK_SQL = `
      SELECT COALESCE(SUM(goods."restockedQty" + goods."damagedQty" + goods."writtenOffQty"), 0) AS units
      FROM goods_back goods
      JOIN return_record returned ON ${ofHeld('returned')} AND returned.id = goods."returnId"
        AND returned.state = 'processed'
      WHERE ${ofHeld('goods')} AND goods."variantId" = held."variantId"`;

/** What each parcel that is lost held and no return brought back, by order and variant, at the price it left with; goods on no record are those of the order's lines, and an order that says nothing of them gives one row of 0 units without a variant (D6439). */
export const lostUnitsSql = (parameters: OfBusiness): string => `
  SELECT held."storeId", held."codOrderId", held."variantId", held."lostAt", held."lostEndId", held."isCounted",
    held."unitCost", (COALESCE(held.units, 0) - back.units)::int AS units
  FROM (${recordedSql(parameters)}
    UNION ALL${unrecordedSql(parameters)}) held
  CROSS JOIN LATERAL (${BROUGHT_BACK_SQL}) back
  WHERE held."variantId" IS NULL OR held.units > back.units`;
