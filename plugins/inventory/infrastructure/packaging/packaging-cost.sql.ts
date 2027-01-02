import {
  businessDaySql,
  collectedAtSql,
  goodsPlaceSql,
  inRangeSql,
  type ProfitParameters,
  profitRowSql,
  reachedBuyerSql,
} from '@cod/shared';

const FIRST_DAMAGED_RETURN_SQL = `SELECT returned.id, returned."processedAt"
    FROM goods_back goods
    JOIN return_record returned ON returned."businessId" = goods."businessId" AND returned."storeId" = goods."storeId"
      AND returned."codOrderId" = goods."codOrderId" AND returned.id = goods."returnId"
    WHERE ${goodsPlaceSql('o')} = 'back' AND goods."businessId" = used."businessId" AND goods."storeId" = used."storeId"
      AND goods."codOrderId" = used."codOrderId" AND goods."reversedAt" IS NULL AND returned.state = 'processed'
      AND goods."damagedQty" + goods."writtenOffQty" > 0
    ORDER BY returned."processedAt", returned.id
    LIMIT 1`;

const ordersGoneSql = (parameters: ProfitParameters): string => `
    SELECT reached.id FROM cod_order reached
    WHERE reached."businessId" = ${parameters.business} AND ${inRangeSql(parameters, collectedAtSql('reached'))}
    UNION ALL
    SELECT lost.id FROM cod_order lost
    WHERE lost."businessId" = ${parameters.business} AND ${inRangeSql(parameters, 'lost."lostAt"')}
    UNION ALL
    SELECT returned."codOrderId" FROM return_record returned
    WHERE returned."businessId" = ${parameters.business} AND ${inRangeSql(parameters, 'returned."processedAt"')}`;

export const USED_PACKAGING_SQL = `
  FROM packaging_use used
  JOIN cod_order o ON o."businessId" = used."businessId" AND o."storeId" = used."storeId" AND o.id = used."codOrderId"
  LEFT JOIN LATERAL (${FIRST_DAMAGED_RETURN_SQL}) damaged ON TRUE
  CROSS JOIN LATERAL (
    SELECT CASE WHEN ${reachedBuyerSql('o')} THEN ${collectedAtSql('o')}
        ELSE COALESCE(o."lostAt", damaged."processedAt") END AS at,
      CASE WHEN ${reachedBuyerSql('o')} THEN NULL ELSE damaged.id END AS "returnId"
  ) gone`;

export const usedForGoodSql = (parameters: ProfitParameters): string => `${USED_PACKAGING_SQL}
  WHERE used."businessId" = ${parameters.business} AND used."isWanted" AND ${inRangeSql(parameters, 'gone.at')}
    AND used."codOrderId" IN (${ordersGoneSql(parameters)})`;

/** Profit rows of the packaging used for good between two instants: one per order and packaging, its cost below 0 (D6441). */
export const packagingCostSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'packaging-used',
    packagingId: 'used."packagingId"',
    ...{ storeId: 'used."storeId"', codOrderId: 'used."codOrderId"', returnId: 'gone."returnId"' },
    ...{ day: businessDaySql('gone.at'), amount: '-COALESCE(used."unitCost", 0)', splitBy: 'ordered' },
    isUnknown: 'used."unitCost" IS NULL',
  })}${usedForGoodSql(parameters)}`;
