import { profitLinesSql } from './profit-lines.sql';
import { ofStoreSql, PARAMETERS, STORE } from './report-parameters';

const PRODUCT = `CASE WHEN entry."splitBy" = 'product' THEN entry.detail ELSE item."productId"::text END`;

export const REPORT_ROWS_SQL = `
  SELECT entry.line, entry.day,
    CASE WHEN entry."splitBy" IS NULL THEN entry.detail END AS category,
    (${STORE} IS NOT NULL AND entry."storeId" IS NULL) AS "isShared",
    SUM(entry.amount)::bigint AS amount,
    BOOL_OR(entry."isUnknown") AS "isUnknown",
    COALESCE(ARRAY_AGG(DISTINCT ${PRODUCT}) FILTER (WHERE entry."isUnknown" AND ${PRODUCT} IS NOT NULL), '{}')
      AS "unpricedProductIds"
  FROM (${profitLinesSql(PARAMETERS)}) entry
  LEFT JOIN cod_order_item item ON item."businessId" = ${PARAMETERS.business} AND item."storeId" = entry."storeId"
    AND item.id = entry."itemId"
  WHERE ${ofStoreSql('entry')} OR entry."storeId" IS NULL
  GROUP BY 1, 2, 3, 4`;
