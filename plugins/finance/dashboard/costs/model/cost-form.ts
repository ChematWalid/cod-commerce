import { daysAfter, dueDaysOf, EXPENSE_BACKDATE_DAYS_MAX, HOME_CURRENCY, isPerOrder, type Schedule } from '@cod/shared';
import { typedAmountOf } from '../../model/amount';
import { type CostFor, FOR_THE_BUSINESS, scopeBodyOf } from './cost-for';

export interface CostForm {
  readonly name: string;
  readonly category: string;
  readonly schedule: Schedule;
  readonly amount: string;
  readonly startsOn: string;
  readonly walletId: string;
  readonly costFor: CostFor;
}

export const SCHEDULE_IDS: Readonly<Record<Schedule, string>> = {
  once: 'finance.schedule-once',
  weekly: 'finance.schedule-weekly',
  monthly: 'finance.schedule-monthly',
  yearly: 'finance.schedule-yearly',
  'per-order': 'finance.schedule-per-order',
};

export const START_LABEL_IDS: Readonly<Record<Schedule, string>> = {
  once: 'finance.day',
  weekly: 'finance.first-payment-on',
  monthly: 'finance.first-payment-on',
  yearly: 'finance.first-payment-on',
  'per-order': 'finance.counts-from',
};

export const emptyCostOn = (today: string): CostForm => ({
  ...{ name: '', category: '', schedule: 'monthly', amount: '', startsOn: today, walletId: '' },
  costFor: FOR_THE_BUSINESS,
});

export const earliestStartOf = (schedule: Schedule, today: string, mayChangePast: boolean): string =>
  isPerOrder(schedule) && !mayChangePast ? today : daysAfter(today, -EXPENSE_BACKDATE_DAYS_MAX);

export function paymentsBookedNow({ schedule, startsOn }: CostForm, today: string): number {
  const isCountable = startsOn >= daysAfter(today, -EXPENSE_BACKDATE_DAYS_MAX);
  return isCountable ? dueDaysOf(schedule, startsOn, null, today).length : 0;
}

export function amountProblemOf(amount: number | null | undefined): string | undefined {
  if (amount === undefined) return 'finance.amount-invalid';
  return amount === null || amount === 0 ? 'finance.amount-needed' : undefined;
}

export type CostProblems = Partial<Record<'name' | 'category' | 'amount' | 'startsOn' | 'wallet', string>>;

export const problemsIn = <Field extends string>(
  found: Readonly<Record<Field, string | undefined>>,
): Partial<Record<Field, string>> =>
  Object.fromEntries(Object.entries(found).filter(([, id]) => id !== undefined)) as Partial<Record<Field, string>>;

export function readCost(form: CostForm, walletId: string | null | undefined) {
  const { schedule, category, startsOn, costFor } = form;
  const name = form.name.trim();
  const amount = typedAmountOf(form.amount, HOME_CURRENCY);
  const isPaidFromWallet = !isPerOrder(schedule) && typeof walletId === 'string';
  const problems: CostProblems = problemsIn({
    name: name === '' ? 'finance.name-needed' : undefined,
    category: category === '' ? 'finance.category-needed' : undefined,
    amount: amountProblemOf(amount),
    startsOn: startsOn === '' ? 'finance.day-needed' : undefined,
    wallet: walletId === undefined && !isPerOrder(schedule) ? 'finance.wallet-needed' : undefined,
  });
  const body = {
    ...{ schedule, category, name, amount: amount ?? 0, startsOn },
    ...scopeBodyOf(costFor),
    ...(isPaidFromWallet ? { walletId } : {}),
  };
  return { body, problems };
}
