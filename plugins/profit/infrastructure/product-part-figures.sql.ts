import { orderOriginsSql, productOrdersSql } from '@cod/plugin-order-intake';
import { allottedAmountsSql } from './allotted-amounts.sql';
import { PARAMETERS } from './report-parameters';
import { amountOfSql, orderOfSql, VIEW_FIGURES, type ViewKey } from './view-figures.sql';

const PRODUCT = '$5::bigint';

const figuresOfOneProductSql = (amounts: ViewKey, orders: string): string => `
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
  ${VIEW_FIGURES}`;

/** What one product earned in each wilaya; what names no order is in none. */
export const WILAYA_FIGURES_SQL = figuresOfOneProductSql(
  { key: 'origin."wilayaCode"', isOutside: 'origin."codOrderId" IS NULL' },
  'origin."wilayaCode"',
);

/** What one product earned with each ad, and without one; what names neither an order nor an ad is in none. */
export const AD_FIGURES_SQL = figuresOfOneProductSql(
  {
    key: 'COALESCE(allotted."adId", origin."adId")',
    isOutside: 'allotted."adId" IS NULL AND origin."codOrderId" IS NULL',
  },
  'origin."adId"',
);
