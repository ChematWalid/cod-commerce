import { goodsPlaceSql, inRangeSql, type ProfitParameters } from '@cod/shared';
import { USED_PACKAGING_SQL, usedForGoodSql } from '../packaging/packaging-cost.sql';
import { IS_STOCK_LOST, UNITS_GONE } from '../profit/stock-lost.sql';

const ofOrder = (table: string): string =>
  `${table}."businessId" = o."businessId" AND ${table}."storeId" = o."storeId" AND ${table}."codOrderId" = o.id`;

const HAS_GOODS_OUT = `EXISTS (
    SELECT 1 FROM goods_move move JOIN fulfillment sent ON sent.id = move."fulfilmentId"
    WHERE ${ofOrder('move')} AND move.units > 0 AND sent.state NOT IN ('Pending', 'Cancelled'))`;
const IS_BACK_ON_SHELF = `(${goodsPlaceSql('o')} = 'back' AND EXISTS (
    SELECT 1 FROM goods_back goods
    WHERE ${ofOrder('goods')} AND goods."reversedAt" IS NULL AND goods."restockedQty" > 0))`;

const UNPRICED_USE_SQL = `${USED_PACKAGING_SQL}
  WHERE used."businessId" = $1 AND used."isWanted" AND used."unitCost" IS NULL
    AND (gone.at IS NOT NULL OR (${HAS_GOODS_OUT} AND NOT ${IS_BACK_ON_SHELF}))`;

export const UNPRICED_PACKAGING_SQL = `
  SELECT used."storeId", used."packagingId", used."codOrderId", NULL::bigint AS "movementId", 0 AS "lostUnits"
  ${UNPRICED_USE_SQL} AND used."storeId" = ANY($2::bigint[])
  UNION ALL
  SELECT movement."storeId", movement."packagingId", NULL, movement.id, ${UNITS_GONE}
  FROM inventory_movement movement
  WHERE movement."businessId" = $1 AND movement."storeId" = ANY($2::bigint[]) AND movement."packagingId" IS NOT NULL
    AND ${IS_STOCK_LOST} AND movement."unitCost" IS NULL`;

export const freePackagingInReportSql = (range: ProfitParameters): string => `
  SELECT used."packagingId" ${usedForGoodSql(range)} AND used."unitCost" IS NULL
  UNION
  SELECT movement."packagingId" FROM inventory_movement movement
  WHERE movement."businessId" = ${range.business} AND movement."packagingId" IS NOT NULL AND ${IS_STOCK_LOST}
    AND movement."unitCost" IS NULL AND ${inRangeSql(range, 'movement."recordedAt"')}`;

export const FILL_USES_SQL = `
  UPDATE packaging_use filled SET "unitCost" = $4::int, "costFilledAt" = $5::timestamptz
  WHERE filled."businessId" = $1 AND filled.id IN (
    SELECT used.id ${UNPRICED_USE_SQL} AND used."storeId" = $2 AND used."packagingId" = $3)`;
