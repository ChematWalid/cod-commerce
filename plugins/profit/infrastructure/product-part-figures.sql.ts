import { orderOriginsSql, productOrdersSql } from '@cod/plugin-order-intake';
import { allottedAmountsSql } from './allotted-amounts.sql';
import { PARAMETERS } from './report-parameters';
import { amountOfSql, orderOfSql, VIEW_FIGURES, type ViewKey } from './view-figures.sql';

const PRODUCT = '$5::bigint';

const figuresOfOneProductSql = (amounts: ViewKey, orders: string, figures = VIEW_FIGURES): string => `
  WITH origin AS MATERIALIZED (${orderOriginsSql(PARAMETERS)}), counted AS (
    ${amountOfSql(amounts)}
    FROM (${allottedAmountsSql(PARAMETERS)}) allotted
    LEFT JOIN origin ON origin."codOrderId" = allotted."codOrderId"
    WHERE allotted."productId" = ${PRODUCT}
    UNION ALL
    ${orderOfSql(orders)}
    FROM (${productOrdersSql(PARAMETERS)}) sale
    JOIN origin ON origin."codOrderId" = sale."codOrderId"
    WHERE sale."productId" = ${PRODUCT}
  )
  ${figures}`;

export const WILAYA_FIGURES_SQL = figuresOfOneProductSql(
  { key: 'origin."wilayaCode"', isOutside: 'origin."codOrderId" IS NULL' },
  'origin."wilayaCode"',
);

const LATEST_CAMPAIGNS = `SELECT DISTINCT ON (origin."adId") origin."adId", origin.campaign FROM origin
    WHERE origin."adId" IS NOT NULL ORDER BY origin."adId", origin."firstOrderId" DESC`;

export const AD_FIGURES_SQL = figuresOfOneProductSql(
  {
    key: 'COALESCE(allotted."adId", origin."adId")',
    isOutside: 'allotted."adId" IS NULL AND origin."codOrderId" IS NULL',
  },
  'origin."adId"',
  `SELECT figures.*, named.campaign FROM (${VIEW_FIGURES}) figures
  LEFT JOIN (${LATEST_CAMPAIGNS}) named ON named."adId" = figures.key`,
);
