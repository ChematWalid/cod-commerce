const DATED_VALUES = {
  expense_amount: { owner: 'expenseId', value: 'amount' },
  exchange_rate: { owner: 'currency', value: 'dzdPer100' },
} as const;

export interface ValueOnDay {
  readonly table: keyof typeof DATED_VALUES;
  readonly businessIdSql: string;
  readonly ownerSql: string;
  readonly daySql: string;
}

export function valueOnDaySql({ table, businessIdSql, ownerSql, daySql }: ValueOnDay): string {
  const columns = DATED_VALUES[table];
  return `(SELECT dated."${columns.value}" FROM "${table}" dated
    WHERE dated."businessId" = ${businessIdSql} AND dated."${columns.owner}" = ${ownerSql} AND dated."validFrom" <= ${daySql}
    ORDER BY dated."validFrom" DESC, dated."id" DESC LIMIT 1)`;
}
