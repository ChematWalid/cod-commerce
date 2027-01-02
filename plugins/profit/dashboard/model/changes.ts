import { bookedOnLink, COSTS_LINK, type ProfitChangeKind, type ProfitChangeView, RATES_LINK } from '@cod/shared';
import type { ReportAccess } from './access';

export const CHANGE_IDS: Readonly<Record<ProfitChangeKind, string>> = {
  'return-reversed': 'profit.change-return-reversed',
  'missing-settled': 'profit.change-missing-settled',
  'cost-filled': 'profit.change-cost-filled',
  'end-corrected': 'profit.change-end-corrected',
  'end-told-late': 'profit.change-end-told-late',
  'acceptance-changed': 'profit.change-acceptance-changed',
  'return-fee-changed': 'profit.change-return-fee-changed',
  'refund-changed': 'profit.change-refund-changed',
  'compensation-changed': 'profit.change-compensation-changed',
  'collection-told-late': 'profit.change-collection-told-late',
  'collection-undone': 'profit.change-collection-undone',
  'collection-released': 'profit.change-collection-released',
  'owed-back-corrected': 'profit.change-owed-back-corrected',
  'expense-changed': 'profit.change-expense-changed',
  'order-expense-changed': 'profit.change-order-expense-changed',
  'expense-redefined': 'profit.change-expense-redefined',
  'salary-changed': 'profit.change-salary-changed',
  'some-cost-changed': 'profit.change-some-cost-changed',
  'ad-spend-changed': 'profit.change-ad-spend-changed',
  'rate-changed': 'profit.change-rate-changed',
};

export type ListedChange = ProfitChangeView & { readonly id: string };

export const listedChangesOf = (rows: readonly ProfitChangeView[]): readonly ListedChange[] =>
  rows.map((row, at) => ({ ...row, id: `${row.recordedAt}-${String(at)}` }));

type CostsPlace = typeof COSTS_LINK | typeof RATES_LINK | ReturnType<typeof bookedOnLink>;

const PLACE_OF: Partial<Record<ProfitChangeKind, (day: string) => CostsPlace>> = {
  'expense-changed': (day) => bookedOnLink('costs', day),
  'salary-changed': (day) => bookedOnLink('costs', day),
  'order-expense-changed': () => COSTS_LINK,
  'expense-redefined': () => COSTS_LINK,
  'ad-spend-changed': (day) => bookedOnLink('ad-spend', day),
  'rate-changed': () => RATES_LINK,
};

export function placeOfChange({ kind, day }: ProfitChangeView, access: ReportAccess): CostsPlace | undefined {
  const place = PLACE_OF[kind]?.(day);
  const isOpen = place?.search.tab === 'costs' ? access.opensCosts : access.opensAdSpend;
  return isOpen ? place : undefined;
}
