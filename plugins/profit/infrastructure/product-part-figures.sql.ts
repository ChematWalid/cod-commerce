import { campaignOfAdSql, orderOriginsSql, productOrdersSql } from '@cod/plugin-order-intake';
import { allottedAmountsSql } from './allotted-amounts.sql';
import { PARAMETERS } from './report-parameters';
import { amountOfSql, orderOfSql, VIEW_FIGURES, type ViewKey } from './view-figures.sql';

const PRODUCT = '$5::bigint';

const ORDERS = 'SELECT allotted."codOrderId" FROM allotted UNION SELECT sale."codOrderId" FROM sale';

const figuresOfOneProductSql = (amounts: ViewKey, orders: string, figures = VIEW_FIGURES): string => `
  WITH allotted AS MATERIALIZED (
    SELECT * FROM (${allottedAmountsSql(PARAMETERS)}) listed WHERE listed."productId" = ${PRODUCT}
  ), sale AS MATERIALIZED (
    SELECT * FROM (${productOrdersSql(PARAMETERS)}) held WHERE held."productId" = ${PRODUCT}
  ), origin AS MATERIALIZED (${orderOriginsSql({ ...PARAMETERS, orders: ORDERS })}), counted AS (
    ${amountOfSql(amounts)}
    FROM allotted
    LEFT JOIN origin ON origin."codOrderId" = allotted."codOrderId"
    UNION ALL
    ${orderOfSql(orders)}
    FROM sale
    JOIN origin ON origin."codOrderId" = sale."codOrderId"
  )
  ${figures}`;

export const WILAYA_FIGURES_SQL = figuresOfOneProductSql(
  { key: 'origin."wilayaCode"', isOutside: 'origin."codOrderId" IS NULL' },
  'origin."wilayaCode"',
);

export const AD_FIGURES_SQL = figuresOfOneProductSql(
  {
    key: 'COALESCE(allotted."adId", origin."adId")',
    isOutside: 'allotted."adId" IS NULL AND origin."codOrderId" IS NULL',
  },
  'origin."adId"',
  `SELECT figures.*, (${campaignOfAdSql({ ...PARAMETERS, ad: 'figures.key' })}) AS campaign
  FROM (${VIEW_FIGURES}) figures`,
);
