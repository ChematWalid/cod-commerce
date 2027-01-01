import {
  type AdOfProductView,
  type AdSpendView,
  type CorrectionView,
  dzdOf,
  type ExchangeRateView,
  type ExpenseEntryView,
  type ExpenseView,
  monthOf,
  PLATFORM_CURRENCY_CODE,
  type SalariesOfMonthView,
  type SalaryPaymentRowView,
  type TenantScope,
} from '@cod/shared';
import { todayOf } from '../../domain/costs/business-day';
import { ProductNotFoundError, RateMissingError } from '../../domain/costs/cost-errors';
import { type Correction, standingAmountOf } from '../../domain/costs/correction';
import { isEnded } from '../../domain/costs/expense';
import { wholeMonthsOf } from '../../domain/costs/salaries';
import { newestOf, type Page, pageOf, type PagePosition, type PageWindow } from '../../domain/page';
import type { ListedAdSpend } from '../../domain/ports/ad-spends.port';
import type { ListedExchangeRate } from '../../domain/ports/exchange-rates.port';
import type { BookedDays, ListedExpense, ListedExpenseEntry } from '../../domain/ports/expenses.port';
import type { ListedSalary, SalariesOfMonth } from '../../domain/ports/salaries.port';
import type { CostPorts } from './cost-ports';

const correctionView = ({ createdAt, ...correction }: Correction): CorrectionView => ({
  ...correction,
  createdAt: createdAt.toISOString(),
});

const expenseView = (expense: ListedExpense, today: string): ExpenseView => {
  const { id, schedule, category, name, storeId, productId, walletId } = expense;
  const { startsOn, nextDueOn, endsOn, amount, amounts } = expense;
  return {
    ...{ id, schedule, category, name, storeId, productId, walletId },
    ...{ startsOn, nextDueOn, endsOn, isEnded: isEnded(expense, today), amount, amounts },
  };
};

const withCorrections = (bookedAmount: number, corrections: readonly Correction[]) => ({
  ...{
    bookedAmount,
    amount: standingAmountOf(bookedAmount, corrections),
    corrections: corrections.map(correctionView),
  },
});

const costView = (entry: ListedExpenseEntry): ExpenseEntryView => {
  const { id, expenseId, name, category, storeId, productId, walletId, dueOn, corrections } = entry;
  return {
    ...{ kind: 'cost', id, expenseId, name, category, storeId, productId, walletId, dueOn },
    ...withCorrections(entry.amount, corrections),
  };
};

const entryView = (entry: ListedExpenseEntry | SalariesOfMonth): ExpenseEntryView | SalariesOfMonthView =>
  'month' in entry
    ? { kind: 'salaries', category: 'salaries', month: entry.month, amount: entry.amount }
    : costView(entry);

const salaryView = (salary: ListedSalary, names: ReadonlyMap<string, string>): SalaryPaymentRowView => {
  const { id, memberId, paidOn, amount, corrections } = salary;
  return { id, memberId, name: names.get(memberId) ?? null, paidOn, ...withCorrections(amount, corrections) };
};

function dzdAt(amount: number, { currency, dzdPer100 }: ListedAdSpend): number {
  if (currency === PLATFORM_CURRENCY_CODE) return amount;
  if (dzdPer100 === null) throw new RateMissingError();
  return dzdOf(amount, dzdPer100);
}

const adSpendView = (spend: ListedAdSpend): AdSpendView => {
  const { id, platform, currency, spentOn, storeId, productId, adId, walletId, note, actorId, corrections } = spend;
  const amount = standingAmountOf(spend.amount, corrections);
  return {
    ...{ id, platform, currency, spentOn, storeId, productId, adId, walletId, note, actorId },
    ...{ bookedAmount: spend.amount, amount, dzd: dzdAt(amount, spend), corrections: corrections.map(correctionView) },
  };
};

const rateView = ({
  id,
  currency,
  dzdPer100,
  validFrom,
  actorId,
  createdAt,
}: ListedExchangeRate): ExchangeRateView => ({
  ...{ id, currency, dzdPer100, validFrom, actorId, createdAt: createdAt.toISOString() },
});

async function viewedPage<Row extends PagePosition, View>(
  { after, limit }: PageWindow,
  read: (window: PageWindow) => Promise<readonly Row[]>,
  view: (row: Row) => View,
): Promise<Page<View>> {
  const { rows, next } = pageOf(await read({ after, limit: limit + 1 }), limit);
  return { rows: rows.map(view), next };
}

export class CostListsService {
  constructor(
    private readonly ports: Pick<
      CostPorts,
      'expenses' | 'entries' | 'salaries' | 'memberNames' | 'adSpends' | 'rates' | 'ads' | 'products'
    >,
  ) {}

  expenses(scope: TenantScope, page: PageWindow): Promise<Page<ExpenseView>> {
    const today = todayOf(new Date());
    return viewedPage(
      page,
      (window) => this.ports.expenses.latestFirst(scope, today, window),
      (expense) => expenseView(expense, today),
    );
  }

  entries(
    scope: TenantScope,
    days: BookedDays,
    page: PageWindow,
  ): Promise<Page<ExpenseEntryView | SalariesOfMonthView>> {
    const { entries, salaries } = this.ports;
    const read = async (window: PageWindow) => {
      const costs = await entries.latestFirst(scope, days, window);
      return newestOf([...costs, ...(await salaries.byMonth(scope, wholeMonthsOf(days)))], window);
    };
    return viewedPage(page, read, entryView);
  }

  async salaries(scope: TenantScope, month: string, page: PageWindow): Promise<Page<SalaryPaymentRowView>> {
    const { first: from, last: to } = monthOf(month);
    const { rows, next } = await viewedPage(
      page,
      (window) => this.ports.salaries.latestFirst(scope, { from, to }, window),
      (salary) => salary,
    );
    const names = await this.ports.memberNames.of(
      scope,
      rows.map(({ memberId }) => memberId),
    );
    return { rows: rows.map((salary) => salaryView(salary, names)), next };
  }

  adSpends(scope: TenantScope, days: BookedDays, page: PageWindow): Promise<Page<AdSpendView>> {
    return viewedPage(page, (window) => this.ports.adSpends.latestFirst(scope, days, window), adSpendView);
  }

  async adsOf(scope: TenantScope, productId: string): Promise<readonly AdOfProductView[]> {
    if (!(await this.ports.products.isInBusiness(scope, productId))) throw new ProductNotFoundError();
    return this.ports.ads.of(scope, productId);
  }

  rates(scope: TenantScope, page: PageWindow): Promise<Page<ExchangeRateView>> {
    return viewedPage(page, (window) => this.ports.rates.latestFirst(scope, window), rateView);
  }
}
