import {
  type ExpenseView,
  FINANCE_ROUTES as R,
  HOME_CURRENCY,
  isolateName,
  isPerOrder,
  type WalletCurrency,
  type Words,
} from '@cod/shared';
import { amountTextOf } from '../../model/amount';
import { type EntrySpec, NO_WALLET } from '../../model/entry';
import type { Write } from '../../model/write';
import type { CostAccess } from './access';

export type CostChange = 'rename' | 'amount' | 'wallet' | 'category' | 'stop';
export type CostAction = CostChange | 'history';

export const COST_ACTION_IDS: Readonly<Record<CostAction, string>> = {
  history: 'finance.cost-history',
  rename: 'finance.rename',
  amount: 'finance.change-amount',
  wallet: 'finance.change-wallet',
  category: 'finance.change-category',
  stop: 'finance.stop-cost',
};

const mayHaveCounted = ({ schedule, startsOn, nextDueOn }: ExpenseView, today: string): boolean =>
  isPerOrder(schedule) ? startsOn <= today : nextDueOn !== startsOn;

const mayChangeWhatComes = ({ walletId, schedule, isEnded }: ExpenseView, access: CostAccess): boolean => {
  const mayMoveMoney = walletId === null || access.usesWallets;
  return !isEnded && mayMoveMoney && (access.editsCosts || (access.correctsCosts && isPerOrder(schedule)));
};

const mayChangeWallet = ({ schedule, isEnded }: ExpenseView, { editsCosts, usesWallets }: CostAccess): boolean =>
  !isEnded && !isPerOrder(schedule) && editsCosts && usesWallets;

export function costActionsOf(cost: ExpenseView, access: CostAccess, today: string): readonly CostAction[] {
  const isOpen: Readonly<Record<CostAction, boolean>> = {
    history: !isPerOrder(cost.schedule),
    rename: access.editsCosts,
    amount: mayChangeWhatComes(cost, access),
    wallet: mayChangeWallet(cost, access),
    category: access.correctsCosts || (access.editsCosts && !mayHaveCounted(cost, today)),
    stop: mayChangeWhatComes(cost, access),
  };
  return (Object.keys(isOpen) as CostAction[]).filter((action) => isOpen[action]);
}

const changeOf = ({ id }: ExpenseView, body: object): Write => ({
  path: R.expense.replace(':id', id),
  method: 'PATCH',
  body,
});

const titleOf = (id: string, { name }: ExpenseView): Words => ({ id, values: { name: isolateName(name) } });

interface Asked {
  readonly today: string;
  readonly mayChangePast: boolean;
}

const laterOf = (day: string, other: string): string => (day > other ? day : other);

function firstDayToChange({ schedule, startsOn, nextDueOn }: ExpenseView, { today, mayChangePast }: Asked) {
  const fromNow = nextDueOn ?? laterOf(today, startsOn);
  return { initial: fromNow, min: isPerOrder(schedule) && mayChangePast ? startsOn : fromNow };
}

const renameOf = (cost: ExpenseView): EntrySpec => ({
  ...{ title: titleOf('finance.rename-of', cost), body: { id: 'finance.rename-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.cost-saved' },
  fields: { name: { labelId: 'finance.cost-name', initial: cost.name } },
  write: ({ name }) => changeOf(cost, { name }),
});

const amountOf = (cost: ExpenseView, asked: Asked): EntrySpec => ({
  ...{ title: titleOf('finance.change-amount-of', cost), body: { id: 'finance.change-amount-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.cost-saved' },
  fields: {
    amount: { labelId: 'finance.new-amount', initial: amountTextOf(cost.amount, HOME_CURRENCY) },
    fixedCurrency: HOME_CURRENCY,
    day: {
      ...{ labelId: 'finance.counts-from', ...firstDayToChange(cost, asked) },
      ...(cost.endsOn === null ? {} : { max: cost.endsOn }),
    },
  },
  write: ({ amount, day: validFrom }) => changeOf(cost, { amount, validFrom }),
});

const walletOf = (cost: ExpenseView): EntrySpec => ({
  ...{ title: titleOf('finance.change-wallet-of', cost), body: { id: 'finance.change-wallet-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.cost-saved' },
  fields: {
    wallet: {
      ...{ labelId: 'finance.paid-from', isHomeOnly: true, noneId: 'finance.without-wallet' },
      initial: cost.walletId ?? NO_WALLET,
    },
  },
  write: ({ walletId }) => changeOf(cost, { walletId }),
});

const categoryOf = (cost: ExpenseView): EntrySpec => ({
  ...{ title: titleOf('finance.change-category-of', cost), body: { id: 'finance.change-category-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.cost-saved' },
  fields: { category: { initial: cost.category } },
  write: ({ category }) => changeOf(cost, { category }),
});

const stopOf = (cost: ExpenseView, { today, mayChangePast }: Asked): EntrySpec => ({
  ...{ title: titleOf('finance.stop-of', cost), body: { id: 'finance.stop-body' } },
  ...{ saveId: 'finance.stop-cost', savedId: 'finance.cost-stopped' },
  fields: {
    day: {
      ...{ labelId: 'finance.last-day', initial: today },
      min: isPerOrder(cost.schedule) && mayChangePast ? cost.startsOn : today,
    },
  },
  write: ({ day: endsOn }) => ({ path: R.expenseStop.replace(':id', cost.id), body: { endsOn } }),
});

const SPEC_OF: Readonly<Record<CostChange, (cost: ExpenseView, asked: Asked) => EntrySpec>> = {
  ...{ rename: renameOf, amount: amountOf, wallet: walletOf, category: categoryOf, stop: stopOf },
};

export const costSpecOf = (action: CostChange, cost: ExpenseView, asked: Asked): EntrySpec =>
  SPEC_OF[action](cost, asked);

export interface Booked {
  readonly id: string;
  readonly amount: number;
}

const correctionTo =
  (route: string, currencyOf: (booked: Booked) => WalletCurrency) =>
  (booked: Booked, name: string): EntrySpec => ({
    title: { id: 'finance.correct-of', values: { name: isolateName(name) } },
    ...{ body: { id: 'finance.correct-cost-body' }, saveId: 'finance.save', savedId: 'finance.cost-corrected' },
    fields: {
      amount: {
        ...{ labelId: 'finance.really-was', initial: amountTextOf(booked.amount, currencyOf(booked)) },
        mayBeZero: true,
      },
      ...{ note: 'needed', fixedCurrency: currencyOf(booked) },
    },
    write: ({ amount, note }) => ({ path: route.replace(':id', booked.id), body: { amount, note } }),
  });

const atHome = (): WalletCurrency => HOME_CURRENCY;

export const correctCostOf = correctionTo(R.expenseCorrection, atHome);
export const correctSalaryOf = correctionTo(R.salaryCorrection, atHome);
export const correctAdSpendOf = (currency: WalletCurrency) => correctionTo(R.adSpendCorrection, () => currency);
