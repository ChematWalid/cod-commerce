import { BUSINESS_TIME_ZONE, collectedAtSql, goodsPlaceSql, reachedBuyerSql } from '@cod/shared';

export interface ProfitParameters {
  readonly business: string;
  readonly from: string;
  readonly before: string;
}

const FIRST_DAMAGED_RETURN_SQL = `SELECT returned.id, returned."processedAt"
    FROM goods_back goods
    JOIN return_record returned ON returned."businessId" = goods."businessId" AND returned."storeId" = goods."storeId"
      AND returned."codOrderId" = goods."codOrderId" AND returned.id = goods."returnId"
    WHERE goods."businessId" = used."businessId" AND goods."storeId" = used."storeId"
      AND goods."codOrderId" = used."codOrderId" AND goods."reversedAt" IS NULL AND returned.state = 'processed'
      AND goods."damagedQty" + goods."writtenOffQty" > 0
    ORDER BY returned."processedAt", returned.id
    LIMIT 1`;

/** Profit rows of the packaging used for good between two instants: one per order and packaging, its cost below 0. */
export const packagingCostSql = ({ business, from, before }: ProfitParameters): string => `
  SELECT used."storeId", used."codOrderId", NULL::bigint AS "itemId", gone."returnId", 'packaging-used' AS line,
    (gone.at AT TIME ZONE '${BUSINESS_TIME_ZONE}')::date::text AS day,
    -COALESCE(used."unitCost", 0) AS amount, used."unitCost" IS NULL AS "isUnknown"
  FROM packaging_use used
  JOIN cod_order o ON o."businessId" = used."businessId" AND o."storeId" = used."storeId" AND o.id = used."codOrderId"
  LEFT JOIN LATERAL (${FIRST_DAMAGED_RETURN_SQL}) damaged ON ${goodsPlaceSql('o')} = 'back'
  CROSS JOIN LATERAL (
    SELECT CASE WHEN ${reachedBuyerSql('o')} THEN ${collectedAtSql('o')}
        ELSE COALESCE(o."lostAt", damaged."processedAt") END AS at,
      CASE WHEN ${reachedBuyerSql('o')} THEN NULL ELSE damaged.id END AS "returnId"
  ) gone
  WHERE used."businessId" = ${business} AND used."isWanted" AND gone.at >= ${from} AND gone.at < ${before}`;
