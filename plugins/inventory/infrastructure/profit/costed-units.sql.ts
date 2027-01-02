import { orderUnitsWorthSql } from '@cod/plugin-order-intake';
import { processedReturnsSql } from '@cod/plugin-returns';
import { collectedAtSql, inRangeSql, type ProfitParameters, reachedBuyerSql, shareSql } from '@cod/shared';
import { lostUnitsSql } from './lost-units.sql';

const COLLECTED_AT = collectedAtSql('o');

const keptSql = (parameters: ProfitParameters): string => `
  SELECT o."storeId", o.id AS "codOrderId", unit."itemId", unit."productId", NULL::bigint AS "returnId",
    unit."variantId", ${COLLECTED_AT} AS at, FALSE AS "isLoss",
    -unit."acceptedUnits"::bigint * COALESCE(sent."unitCost", 0) AS amount, sent."unitCost" IS NULL AS "isUnknown"
  FROM cod_order o
  JOIN (${orderUnitsWorthSql(parameters)}) unit ON unit."storeId" = o."storeId" AND unit."codOrderId" = o.id
  LEFT JOIN goods_out sent ON sent."businessId" = o."businessId" AND sent."storeId" = o."storeId"
    AND sent."codOrderId" = o.id AND sent."variantId" = unit."variantId"
  WHERE o."businessId" = ${parameters.business} AND ${reachedBuyerSql('o')} AND unit."acceptedUnits" > 0
    AND ${inRangeSql(parameters, COLLECTED_AT)}`;

const expectedSql = (parameters: ProfitParameters): string => `
        SELECT returned.*, unit."productId", COALESCE(returned."componentId", returned."itemId") AS "unitId",
          CASE WHEN ${reachedBuyerSql('o')} AND returned.kind <> 'refused'
            THEN returned.quantity - returned."refusedQuantity" ELSE 0 END AS sold
        FROM (${processedReturnsSql(parameters)}) returned
        JOIN cod_order o ON o."businessId" = ${parameters.business} AND o."storeId" = returned."storeId"
          AND o.id = returned."codOrderId"
        LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON unit."storeId" = returned."storeId"
          AND unit."codOrderId" = returned."codOrderId" AND unit."itemId" = returned."itemId"
          AND unit."componentId" IS NOT DISTINCT FROM returned."componentId"
        WHERE ${inRangeSql(parameters, 'returned."processedAt"')}`;

const SOLD_OF_VARIANT = 'SUM(expected.sold) OVER (PARTITION BY expected."returnId", expected."variantId")';

const returnedSql = (parameters: ProfitParameters): string => `
  SELECT weighed."storeId", weighed."codOrderId", weighed."itemId", weighed."productId", weighed."returnId",
    weighed."variantId", weighed."processedAt" AS at, weighed.gone > 0 AS "isLoss",
    ${shareSql({
      amount: '-weighed.gone * COALESCE(weighed."unitCost", 0)',
      weight: 'weighed.weight',
      among: 'weighed."returnId", weighed."variantId"',
      by: 'weighed."unitId"',
    })} AS amount,
    weighed."unitCost" IS NULL AS "isUnknown"
  FROM (
    SELECT back.*, CASE WHEN back.gone < 0 THEN back.sold ELSE back.quantity - back.sold END AS weight
    FROM (
      SELECT expected.*, sent."unitCost", goods."damagedQty" + goods."writtenOffQty"
        + LEAST(goods."missingQty", ${SOLD_OF_VARIANT}) - ${SOLD_OF_VARIANT} AS gone
      FROM (${expectedSql(parameters)}) expected
      JOIN goods_back goods ON goods."businessId" = ${parameters.business} AND goods."storeId" = expected."storeId"
        AND goods."returnId" = expected."returnId" AND goods."variantId" = expected."variantId"
      LEFT JOIN goods_out sent ON sent."businessId" = ${parameters.business} AND sent."storeId" = expected."storeId"
        AND sent."codOrderId" = expected."codOrderId" AND sent."variantId" = expected."variantId"
    ) back
  ) weighed
  WHERE weighed.gone <> 0 AND weighed.weight > 0`;

const lostSql = (parameters: ProfitParameters): string => `
  SELECT lost."storeId", lost."codOrderId", unit."itemId", unit."productId", NULL::bigint AS "returnId",
    lost."variantId", lost."lostAt" AS at, TRUE AS "isLoss",
    ${shareSql({
      amount: '-lost.units::bigint * COALESCE(lost."unitCost", 0)',
      weight: 'COALESCE(unit."orderedUnits", 1)',
      among: 'lost."codOrderId", lost."variantId"',
      by: 'COALESCE(unit."componentId", unit."itemId")',
    })} AS amount,
    lost."unitCost" IS NULL AS "isUnknown"
  FROM (${lostUnitsSql(parameters)}) lost
  LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON unit."storeId" = lost."storeId"
    AND unit."codOrderId" = lost."codOrderId" AND unit."variantId" = lost."variantId"
  WHERE ${inRangeSql(parameters, 'lost."lostAt"')}`;

export const costedUnitsSql = (parameters: ProfitParameters): string =>
  [keptSql(parameters), returnedSql(parameters), lostSql(parameters)].join('\n  UNION ALL');
