import { orderUnitsWorthSql } from '@cod/plugin-order-intake';
import {
  businessDateSql,
  collectedAtSql,
  dayStartSql,
  dzdSql,
  type ExpenseCategory,
  inRangeSql,
  PLATFORM_CURRENCY_CODE,
  type ProfitParameters,
  profitRowSql,
  reachedBuyerSql,
} from '@cod/shared';
import { valueOnDaySql } from '../costs/value-on-day.sql';

const SALARIES: ExpenseCategory = 'salaries';
const dayTextSql = (day: string): string => `to_char(${day}, 'YYYY-MM-DD')`;

const bookedSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'expenses',
    ...{ storeId: 'expense."storeId"', productId: 'expense."productId"', day: dayTextSql('entry."dueOn"') },
    amount: '-entry.amount',
    detail: 'expense.category',
  })}
  FROM expense_entry entry
  JOIN expense ON expense."businessId" = entry."businessId" AND expense.id = entry."expenseId"
  WHERE entry."businessId" = ${parameters.business} AND ${inRangeSql(parameters, dayStartSql('entry."dueOn"'))}`;

const salariesSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'expenses',
    ...{ storeId: 'NULL', day: dayTextSql('entry."dueOn"'), amount: '-entry.amount', detail: `'${SALARIES}'` },
  })}
  FROM expense_entry entry
  WHERE entry."businessId" = ${parameters.business} AND entry."salaryPaymentId" IS NOT NULL
    AND ${inRangeSql(parameters, dayStartSql('entry."dueOn"'))}`;

const COLLECTED_AT = collectedAtSql('o');

const pricedDaysSql = (parameters: ProfitParameters): string => `
    WITH priced AS MATERIALIZED (
      SELECT expense."storeId", expense."productId", expense.category, calendar.day::date AS day, ${valueOnDaySql({
        table: 'expense_amount',
        ...{ businessIdSql: 'expense."businessId"', ownerSql: 'expense.id', daySql: 'calendar.day::date' },
      })} AS amount
      FROM expense
      CROSS JOIN LATERAL generate_series(
        GREATEST(expense."startsOn", ${businessDateSql(parameters.from)})::timestamp,
        LEAST(expense."endsOn", ${businessDateSql(parameters.before)})::timestamp, interval '1 day') calendar (day)
      WHERE expense."businessId" = ${parameters.business} AND expense.schedule = 'per-order'
    )
    SELECT priced."storeId", priced."productId", priced.category, priced.day, SUM(priced.amount) AS amount
    FROM priced GROUP BY 1, 2, 3, 4`;

const perOrderSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'expenses',
    ...{ storeId: 'reached."storeId"', codOrderId: 'reached.id', productId: 'priced."productId"' },
    ...{ day: dayTextSql('priced.day'), amount: '-priced.amount', splitBy: 'ordered', detail: 'priced.category' },
  })}
  FROM (
    SELECT o."storeId", o.id, ${businessDateSql(COLLECTED_AT)} AS day
    FROM cod_order o
    WHERE o."businessId" = ${parameters.business} AND ${reachedBuyerSql('o')} AND ${inRangeSql(parameters, COLLECTED_AT)}
  ) reached
  JOIN (${pricedDaysSql(parameters)}) priced ON priced.day = reached.day
    AND COALESCE(priced."storeId", reached."storeId") = reached."storeId"
  WHERE priced."productId" IS NULL OR EXISTS (
    SELECT FROM (${orderUnitsWorthSql(parameters)}) unit
    WHERE unit."storeId" = reached."storeId" AND unit."codOrderId" = reached.id
      AND unit."productId" = priced."productId")`;

const RATE = valueOnDaySql({
  table: 'exchange_rate',
  ...{ businessIdSql: 'spend."businessId"', ownerSql: 'spend.currency', daySql: 'spend."spentOn"' },
});

const adSpendSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'ad-spend',
    ...{ storeId: 'spend."storeId"', productId: 'spend."productId"', adId: 'spend."adId"' },
    day: dayTextSql('spend."spentOn"'),
    amount: `-CASE spend.currency WHEN '${PLATFORM_CURRENCY_CODE}' THEN standing.amount
      ELSE ${dzdSql('standing.amount', RATE)} END`,
    detail: 'spend.platform',
  })}
  FROM ad_spend spend
  CROSS JOIN LATERAL (
    SELECT spend.amount + COALESCE(SUM(correction.amount), 0) AS amount
    FROM ad_spend correction
    WHERE correction."businessId" = spend."businessId" AND correction."aboutId" = spend.id
  ) standing
  WHERE spend."businessId" = ${parameters.business} AND spend."aboutId" IS NULL
    AND ${inRangeSql(parameters, dayStartSql('spend."spentOn"'))}`;

/** Profit rows of costs, salaries and ad spend between two instants: what was booked, and what each delivered order cost (D6412, D6423). */
export const costLinesSql = (parameters: ProfitParameters): string =>
  [bookedSql, salariesSql, perOrderSql, adSpendSql].map((linesSql) => linesSql(parameters)).join('\n  UNION ALL');
