import lines from './profit-lines.json';

export type ProfitLineKey = keyof typeof lines;
export type ProfitGroup = 'collected' | 'goods' | 'delivery' | 'returns' | 'carriers' | 'ads' | 'expenses';

/** What is taken off the gross profit to give the net one. */
export const AFTER_GROSS_PROFIT: readonly ProfitGroup[] = ['ads', 'expenses'];

const GROUP_OF_LINE = lines as Readonly<Record<ProfitLineKey, { readonly group: ProfitGroup }>>;

/** Every line of the profit report with the group it adds to, in the order they are shown. */
export const PROFIT_LINES: readonly { readonly key: ProfitLineKey; readonly group: ProfitGroup }[] = (
  Object.keys(lines) as ProfitLineKey[]
).map((key) => ({ key, group: GROUP_OF_LINE[key].group }));
