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
    SELECT bearer."productId", ${PART} AS amount, shared."isUnknown" AND bearer.goods > 0 AS "isUnknown"
    FROM (
      SELECT allotted."storeId", SUM(allotted.amount) AS amount, bool_or(allotted."isUnknown") AS "isUnknown"
      FROM allotted WHERE NOT allotted."isOfProduct" GROUP BY 1
    ) shared
    JOIN (
      SELECT allotted."storeId", allotted."productId", SUM(allotted.amount) AS goods FROM allotted
      WHERE allotted."isOfProduct" AND allotted."isGoods" AND NOT allotted."isCredit" GROUP BY 1, 2
    ) bearer ON shared."storeId" IS NULL OR shared."storeId" = bearer."storeId"
    WHERE ${IS_SPREAD}`;

export const PRODUCT_FIGURES_SQL = `
  WITH allotted AS MATERIALIZED (${allottedAmountsSql(PARAMETERS)}), spread AS (${SPREAD}
  ), counted AS (
    ${amountOfSql({ key: 'allotted."productId"', isOutside: 'NOT allotted."isOfProduct"' })}
    FROM allotted
    UNION ALL
    SELECT spread."productId"::text, FALSE, FALSE, FALSE, spread.amount, spread."isUnknown", NULL, NULL, NULL FROM spread
    WHERE spread.amount IS NOT NULL
    UNION ALL
    SELECT NULL, TRUE, FALSE, FALSE, -spread.amount, FALSE, NULL, NULL, NULL FROM spread WHERE spread.amount IS NOT NULL
    UNION ALL
    ${orderOfSql('sale."productId"')}
    FROM (${productOrdersSql(PARAMETERS)}) sale
  )
  ${VIEW_FIGURES}`;
