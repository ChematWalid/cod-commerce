import { inRangeSql, type ProfitParameters } from '@cod/shared';
import { usedForGoodSql } from '../packaging/packaging-cost.sql';
import { IS_STOCK_LOST, UNITS_GONE } from '../profit/stock-lost.sql';

/** What lacks a buy price: one row for each order that took a packaging, and for each change of its shelf. */
export const UNPRICED_PACKAGING_SQL = `
  SELECT used."storeId", used."packagingId", used."codOrderId", NULL::bigint AS "movementId", 0 AS "lostUnits"
  FROM packaging_use used
  WHERE used."businessId" = $1 AND used."storeId" = ANY($2::bigint[]) AND used."isWanted" AND used."unitCost" IS NULL
  UNION ALL
  SELECT movement."storeId", movement."packagingId", NULL, movement.id, ${UNITS_GONE}
  FROM inventory_movement movement
  WHERE movement."businessId" = $1 AND movement."storeId" = ANY($2::bigint[]) AND movement."packagingId" IS NOT NULL
    AND ${IS_STOCK_LOST} AND movement."unitCost" IS NULL`;

/** The packagings the profit report of a range counts as free. */
export const freePackagingInReportSql = (range: ProfitParameters): string => `
  SELECT used."packagingId" ${usedForGoodSql(range)} AND used."unitCost" IS NULL
  UNION
  SELECT movement."packagingId" FROM inventory_movement movement
  WHERE movement."businessId" = ${range.business} AND movement."packagingId" IS NOT NULL AND ${IS_STOCK_LOST}
    AND movement."unitCost" IS NULL AND ${inRangeSql(range, 'movement."recordedAt"')}`;

export const FILL_USES_SQL = `
  UPDATE packaging_use used SET "unitCost" = $4::int, "costFilledAt" = $5::timestamptz
  WHERE used."businessId" = $1 AND used."storeId" = $2 AND used."packagingId" = $3
    AND used."isWanted" AND used."unitCost" IS NULL`;
