import { ofStoreSql } from '@cod/shared';
import { profitLinesSql } from './profit-lines.sql';
import { PARAMETERS } from './report-parameters';

const { store } = PARAMETERS;

export const REPORT_ROWS_SQL = `
  SELECT entry.line, entry.day, entry.detail AS category,
    (${store} IS NOT NULL AND entry."storeId" IS NULL) AS "isShared",
    SUM(entry.amount)::bigint AS amount,
    COALESCE(ARRAY_AGG(DISTINCT entry."productId"::text) FILTER (WHERE entry."isUnknown"), '{}') AS "unpricedProductIds"
  FROM (${profitLinesSql(PARAMETERS)}) entry
  WHERE ${ofStoreSql(store, 'entry')} OR entry."storeId" IS NULL
  GROUP BY 1, 2, 3, 4`;
