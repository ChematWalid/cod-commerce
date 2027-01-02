import type { AdOfProductView } from '@cod/shared';
import { vi } from 'vitest';
import type { CostPorts } from '../../application/costs/cost-ports';
import type { NewAdSpend } from '../../domain/costs/ad-spend';
import { standingAmountOf } from '../../domain/costs/correction';
import { AdSpendNotFoundError, ExpenseAmountMissingError } from '../../domain/costs/cost-errors';
import type { DatedAmount, Expense } from '../../domain/costs/expense';
import type { BookedAmounts } from '../../domain/ports/booked-amounts.port';
import type { CorrectedAmountFacts, PastRateFacts } from '../../domain/ports/correction-signals.port';
import type { NewExchangeRate } from '../../domain/ports/exchange-rates.port';
import type { BookedExpense } from '../../domain/ports/due-expense-run.port';
import type { ExpenseCharge, ExpenseDue, PastChange } from '../../domain/ports/expenses.port';
import { salaryEntries } from './salary-entries';
import { walletWorld } from './wallet-world';

const refused = (): never => {
  throw new Error('the lists are read from the database only');
};

export function costWorld() {
  const wallets = walletWorld();
  const { nextId, keys, ledger } = wallets.ports;
  const expenses = new Map<string, Expense>();
  const amounts: (DatedAmount & { readonly expenseId: string })[] = [];
  const charges: (ExpenseCharge & { readonly id: string })[] = [];
  const changes: Omit<PastChange, 'actorId'>[] = [];
  const adSpends: (NewAdSpend & { readonly id: string })[] = [];
  const corrections: { readonly aboutId: string; readonly amount: number }[] = [];
  const rates: NewExchangeRate[] = [];
  const booked: BookedExpense[] = [];
  const told: (CorrectedAmountFacts | PastRateFacts)[] = [];
  const salaries = salaryEntries(nextId);
  const memberNames = new Map<string, string>();
  const salariesBooked = new Map<string, number>();
  const productsOf = new Map([['5', ['50']]]);
  const ads = new Map<string, readonly AdOfProductView[]>([['50', [{ adId: 'ad-1', campaign: 'Winter' }]]]);
  const productNames = new Map([['50', 'Watch']]);
  const productNamesOf = vi.fn<CostPorts['productNames']['of']>(() => Promise.resolve(productNames));
  const settings = { hasNoFixedCosts: true };

  const expenseOf = (id: string): Expense => {
    const expense = expenses.get(id);
    if (expense === undefined) throw new Error(`no cost ${id}`);
    return expense;
  };

  const amountOn = ({ expenseId, dueOn }: ExpenseDue): number => {
    const [found] = amounts
      .filter((dated) => dated.expenseId === expenseId && dated.validFrom <= dueOn)
      .reverse()
      .sort((one, other) => other.validFrom.localeCompare(one.validFrom));
    if (found === undefined) throw new ExpenseAmountMissingError();
    return found.amount;
  };

  const ports: CostPorts = {
    signals: {
      booked: (_tx, expense) => {
        booked.push(expense);
        return Promise.resolve();
      },
    },
    corrections: {
      amountCorrected: (_tx, facts) => Promise.resolve(void told.push(facts)),
      pastRateChanged: (_tx, facts) => Promise.resolve(void told.push(facts)),
    },
    ...{ keys, ledger, wallets: wallets.ports.wallets, activity: wallets.ports.activity },
    settings: {
      returnFee: () => Promise.resolve(200),
      saveReturnFee: () => Promise.resolve(nextId()),
      hasNoFixedCosts: () => Promise.resolve(settings.hasNoFixedCosts),
      saveNoFixedCosts: (_tx, hasNoFixedCosts) => {
        settings.hasNoFixedCosts = hasNoFixedCosts;
        return Promise.resolve('900');
      },
      forgetNoFixedCosts: () => {
        settings.hasNoFixedCosts = false;
        return Promise.resolve();
      },
    },
    stores: { has: (_scope, id) => Promise.resolve(id === '5' || id === '6') },
    products: {
      isInStore: (_scope, storeId, productId) => Promise.resolve(productsOf.get(storeId)?.includes(productId) === true),
      isInBusiness: (_scope, productId) => Promise.resolve([...productsOf.values()].flat().includes(productId)),
    },
    ads: {
      isOf: (_scope, productId, adId) => Promise.resolve((ads.get(productId) ?? []).some((ad) => ad.adId === adId)),
      of: (_scope, productId, limit) => Promise.resolve((ads.get(productId) ?? []).slice(0, limit)),
    },
    productSearch: { page: refused },
    productNames: { of: productNamesOf },
    expenses: {
      insert: (_tx, expense) => {
        const id = nextId();
        expenses.set(id, { ...expense, id, endsOn: null });
        return Promise.resolve(id);
      },
      lock: (_tx, id) => Promise.resolve(expenses.get(id) ?? null),
      change: (_tx, id, patch) => {
        expenses.set(id, { ...expenseOf(id), ...patch });
        return Promise.resolve();
      },
      setAmount: (_tx, expenseId, { amount, validFrom }) => {
        amounts.push({ expenseId, amount, validFrom });
        return Promise.resolve();
      },
      dueBy: (_scope, day) =>
        Promise.resolve([...expenses.values()].filter(({ nextDueOn }) => nextDueOn !== null && nextDueOn <= day)),
      amountsOn: (_scope, dues) => Promise.resolve(dues.map((due) => ({ ...due, amount: amountOn(due) }))),
      noteChange: (_tx, _id, { kind, fromDay }) => {
        changes.push({ kind, fromDay });
        return Promise.resolve();
      },
      namesOf: (_scope, ids) =>
        Promise.resolve(
          new Map([...expenses.values()].flatMap(({ id, name }) => (ids.includes(id) ? [[id, name] as const] : []))),
        ),
      isInUse: (_tx, walletId) =>
        Promise.resolve([...expenses.values()].some((one) => one.walletId === walletId && one.nextDueOn !== null)),
      latestFirst: refused,
    },
    entries: {
      salariesBooked: () => Promise.resolve(salariesBooked),
      book: (_tx, charge) => {
        const id = nextId();
        charges.push({ ...charge, id });
        return Promise.resolve(id);
      },
      lastBookedOn: (_tx, expenseId) =>
        Promise.resolve(charges.filter((charge) => charge.expenseId === expenseId).at(-1)?.dueOn ?? null),
      latestFirst: refused,
    },
    salaries: salaries.salaries,
    memberNames: { of: () => Promise.resolve(memberNames) },
    adSpends: {
      insert: (_tx, spend) => {
        const id = nextId();
        adSpends.push({ ...spend, id });
        return Promise.resolve(id);
      },
      isAnyIn: (_scope, currency) => Promise.resolve(adSpends.some((spend) => spend.currency === currency)),
      latestFirst: refused,
    },
    rates: {
      insert: (_tx, rate) => {
        rates.push(rate);
        return Promise.resolve(nextId());
      },
      isKnownOn: (_scope, currency, day) =>
        Promise.resolve(rates.some((rate) => rate.currency === currency && rate.validFrom <= day)),
      isAnyOf: (_scope, currency) => Promise.resolve(rates.some((rate) => rate.currency === currency)),
      latestFirst: refused,
    },
  };

  const correctionsOf = (id: string) => corrections.filter(({ aboutId }) => aboutId === id);
  const bookedAdSpends: BookedAmounts = {
    kind: 'ad-spend',
    ledgerType: 'ad-spend-correction',
    change: 'ad-spend-corrected',
    lockStanding: (_tx, id) => {
      const spend = adSpends.find((one) => one.id === id);
      if (spend === undefined) return Promise.reject(new AdSpendNotFoundError());
      const { walletId, currency, storeId } = spend;
      const standing = standingAmountOf(spend.amount, correctionsOf(id));
      return Promise.resolve({ id, standing, walletId, currency, storeId });
    },
    appendCorrection: (_tx, aboutId, { amount }) => {
      corrections.push({ aboutId, amount });
      return Promise.resolve(nextId());
    },
  };

  return {
    ...{ wallets, ports, expenses, expenseOf, amounts, charges, changes, adSpends, corrections, rates, settings },
    ...{ ads, booked, told, salariesBooked, salaries, memberNames, productNamesOf },
    bookedAdSpends,
  };
}
