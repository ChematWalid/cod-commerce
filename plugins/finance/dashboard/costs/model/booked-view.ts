import { type CorrectionView, type ExpenseEntriesView, signOf } from '@cod/shared';

export type BookedRow = ExpenseEntriesView['rows'][number] & { readonly id: string };

export const bookedRowsOf = (rows: ExpenseEntriesView['rows']): readonly BookedRow[] =>
  rows.map((row) => ('id' in row ? row : { ...row, id: row.month }));

export const CORRECTION_IDS = {
  plus: 'finance.correction-added',
  minus: 'finance.correction-taken-off',
  none: 'finance.correction-added',
} as const;

export const correctionIdOf = ({ amount }: Pick<CorrectionView, 'amount'>): string => CORRECTION_IDS[signOf(amount)];

const MID_MONTH = '-15';
export const dayInMonth = (month: string): string => `${month}${MID_MONTH}`;
