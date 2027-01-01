import {
  type AdOfProductView,
  type AdSpendView,
  type CorrectionView,
  dzdOf,
  type ExchangeRateView,
  type ExpenseEntryView,
  type ExpenseView,
  PLATFORM_CURRENCY_CODE,
  type TenantScope,
} from '@cod/shared';
import { todayOf } from '../../domain/costs/business-day';
import { ProductNotFoundError, RateMissingError } from '../../domain/costs/cost-errors';
import { type Correction, standingAmountOf } from '../../domain/costs/correction';
import { isEnded } from '../../domain/costs/expense';
import { type Page, pageOf, type PagePosition, type PageWindow } from '../../domain/page';
import type { ListedAdSpend } from '../../domain/ports/ad-spends.port';
import type { ListedExchangeRate } from '../../domain/ports/exchange-rates.port';
import type { BookedDays, ListedExpense, ListedExpenseEntry } from '../../domain/ports/expenses.port';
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

const entryView = (entry: ListedExpenseEntry): ExpenseEntryView => {
  const { id, expenseId, name, category, storeId, productId, walletId, dueOn, corrections } = entry;
  return {
    ...{ id, expenseId, name, category, storeId, productId, walletId, dueOn, bookedAmount: entry.amount },
    ...{ amount: standingAmountOf(entry.amount, corrections), corrections: corrections.map(correctionView) },
  };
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
    private readonly ports: Pick<CostPorts, 'expenses' | 'entries' | 'adSpends' | 'rates' | 'ads' | 'products'>,
  ) {}

  expenses(scope: TenantScope, page: PageWindow): Promise<Page<ExpenseView>> {
    const today = todayOf(new Date());
    return viewedPage(
      page,
      (window) => this.ports.expenses.latestFirst(scope, today, window),
      (expense) => expenseView(expense, today),
    );
  }

  entries(scope: TenantScope, days: BookedDays, page: PageWindow): Promise<Page<ExpenseEntryView>> {
    return viewedPage(page, (window) => this.ports.entries.latestFirst(scope, days, window), entryView);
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
