import { productOrdersSql } from '@cod/plugin-order-intake';
import { shareSql } from '@cod/shared';
import { allottedAmountsSql } from './allotted-amounts.sql';
import { PARAMETERS } from './report-parameters';
import { amountOfSql, orderOfSql, VIEW_FIGURES } from './view-figures.sql';

const IS_SPREAD = '$5::boolean';

const PART = shareSql({
  ...{ amount: 'shared.amount', weight: 'bearer.goods', among: 'shared."storeId"' },
  by: 'bearer."storeId", bearer."productId"',
});

const SPREAD = `
    SELECT bearer."productId", ${PART} AS amount
    FROM (
      SELECT allotted."storeId", SUM(allotted.amount) AS amount FROM allotted WHERE NOT allotted."isOfProduct" GROUP BY 1
    ) shared
    JOIN (
      SELECT allotted."storeId", allotted."productId", SUM(allotted.amount) AS goods FROM allotted
      WHERE allotted."isOfProduct" AND allotted."isGoods" AND NOT allotted."isCredit" GROUP BY 1, 2
    ) bearer ON shared."storeId" IS NULL OR shared."storeId" = bearer."storeId"
    WHERE ${IS_SPREAD}`;

/** What each product of a range earned, and what no product carries; with `$5` that is shared over the products by the goods they sold (D6426). */
export const PRODUCT_FIGURES_SQL = `
  WITH allotted AS MATERIALIZED (${allottedAmountsSql(PARAMETERS)}), spread AS (${SPREAD}
  ), counted AS (
    ${amountOfSql({ key: 'allotted."productId"', isOutside: 'NOT allotted."isOfProduct"' })}
    FROM allotted
    UNION ALL
    SELECT spread."productId"::text, FALSE, FALSE, FALSE, spread.amount, FALSE, NULL, NULL, NULL FROM spread
    WHERE spread.amount IS NOT NULL
    UNION ALL
    SELECT NULL, TRUE, FALSE, FALSE, -spread.amount, FALSE, NULL, NULL, NULL FROM spread WHERE spread.amount IS NOT NULL
    UNION ALL
    ${orderOfSql('sale."productId"')}
    FROM (${productOrdersSql(PARAMETERS)}) sale
  )
  ${VIEW_FIGURES}`;
