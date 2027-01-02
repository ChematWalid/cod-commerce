import { changedSinceSql, dayStartSql, inRangeSql, profitChangeSql, type ProfitParameters } from '@cod/shared';

const firstDayReached = (day: string, { from }: ProfitParameters): string => `GREATEST(${dayStartSql(day)}, ${from})`;
const isStillThere = ({ from }: ProfitParameters): string =>
  `COALESCE(${dayStartSql('expense."endsOn"')} >= ${from}, TRUE)`;

const BOOKED = { at: dayStartSql('entry."dueOn"'), recordedAt: 'entry."createdAt"' } as const;

const bookedSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({ kind: 'expense-changed', storeId: 'expense."storeId"', expenseId: 'expense.id', ...BOOKED })}
  FROM expense_entry entry
  JOIN expense ON expense."businessId" = entry."businessId" AND expense.id = entry."expenseId"
  WHERE entry."businessId" = ${parameters.business} AND ${changedSinceSql(parameters, BOOKED)}`;

const salariesSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({ kind: 'salary-changed', storeId: 'NULL', ...BOOKED })}
  FROM expense_entry entry
  WHERE entry."businessId" = ${parameters.business} AND entry."salaryPaymentId" IS NOT NULL
    AND ${changedSinceSql(parameters, BOOKED)}`;

const perOrderAmountsSql = (parameters: ProfitParameters): string => {
  const changed = { at: firstDayReached('dated."validFrom"', parameters), recordedAt: 'dated."createdAt"' };
  return `
  ${profitChangeSql({
    kind: 'order-expense-changed',
    ...{ storeId: 'expense."storeId"', expenseId: 'expense.id', ...changed },
  })}
  FROM expense_amount dated
  JOIN expense ON expense."businessId" = dated."businessId" AND expense.id = dated."expenseId"
    AND expense.schedule = 'per-order'
  WHERE dated."businessId" = ${parameters.business} AND ${isStillThere(parameters)}
    AND ${changedSinceSql(parameters, changed)}
    AND NOT EXISTS (
      SELECT FROM expense_amount later
      WHERE later."businessId" = dated."businessId" AND later."expenseId" = dated."expenseId"
        AND later."validFrom" > dated."validFrom" AND ${dayStartSql('later."validFrom"')} <= ${parameters.from})`;
};

const expenseChangesSql = (parameters: ProfitParameters): string => {
  const day = dayStartSql('entry."dueOn"');
  const changed = {
    at: `CASE WHEN expense.schedule = 'per-order' THEN ${firstDayReached('change."fromDay"', parameters)} ELSE (
      SELECT MIN(${day}) FROM expense_entry entry
      WHERE entry."businessId" = expense."businessId" AND entry."expenseId" = expense.id
        AND ${inRangeSql(parameters, day)}) END`,
    recordedAt: 'change."createdAt"',
  };
  return `
  ${profitChangeSql({
    kind: 'expense-redefined',
    ...{ storeId: 'expense."storeId"', expenseId: 'expense.id', ...changed },
  })}
  FROM expense_change change
  JOIN expense ON expense."businessId" = change."businessId" AND expense.id = change."expenseId"
  WHERE change."businessId" = ${parameters.business} AND ${changedSinceSql(parameters, changed)}
    AND (change.kind <> 'category' OR ${isStillThere(parameters)})`;
};

const SPENT = { at: dayStartSql('spend."spentOn"'), recordedAt: 'spend."createdAt"' } as const;

const adSpendSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({
    kind: 'ad-spend-changed',
    ...{ storeId: 'spend."storeId"', adSpendId: 'COALESCE(spend."aboutId", spend.id)', ...SPENT },
  })}
  FROM ad_spend spend
  WHERE spend."businessId" = ${parameters.business} AND ${changedSinceSql(parameters, SPENT)}`;

const ratesSql = (parameters: ProfitParameters): string => {
  const changed = { at: dayStartSql('reached.day'), recordedAt: 'rate."createdAt"' };
  return `
  ${profitChangeSql({ kind: 'rate-changed', storeId: 'NULL', rateId: 'rate.id', ...changed })}
  FROM exchange_rate rate
  CROSS JOIN LATERAL (
    SELECT MIN(spend."spentOn") AS day FROM ad_spend spend
    WHERE spend."businessId" = rate."businessId" AND spend.currency = rate.currency
      AND spend."spentOn" >= rate."validFrom" AND ${inRangeSql(parameters, SPENT.at)}
      AND NOT EXISTS (
        SELECT FROM exchange_rate later
        WHERE later."businessId" = rate."businessId" AND later.currency = rate.currency
          AND later."validFrom" > rate."validFrom" AND later."validFrom" <= spend."spentOn")
  ) reached
  WHERE rate."businessId" = ${parameters.business} AND ${changedSinceSql(parameters, changed)}`;
};

export const costChangesSql = (parameters: ProfitParameters): string =>
  [bookedSql, salariesSql, perOrderAmountsSql, expenseChangesSql, adSpendSql, ratesSql]
    .map((changesSql) => changesSql(parameters))
    .join('\n  UNION ALL');
