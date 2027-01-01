const DATED_VALUES = {
  expense_amount: { owner: 'expenseId', value: 'amount' },
  exchange_rate: { owner: 'currency', value: 'dzdPer100' },
} as const;

export interface ValueOnDay {
  readonly table: keyof typeof DATED_VALUES;
  readonly businessId: string;
  readonly owner: string;
  readonly day: string;
}

/** The value that counts on a day: the newest row of the latest day up to it, or null. Every name is SQL. */
export function valueOnDaySql({ table, businessId, owner, day }: ValueOnDay): string {
  const columns = DATED_VALUES[table];
  return `(SELECT dated."${columns.value}" FROM "${table}" dated
    WHERE dated."businessId" = ${businessId} AND dated."${columns.owner}" = ${owner} AND dated."validFrom" <= ${day}
    ORDER BY dated."validFrom" DESC, dated."id" DESC LIMIT 1)`;
}
