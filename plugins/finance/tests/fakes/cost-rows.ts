import type { Schedule } from '@cod/shared';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { BUSINESS, IN_TIME, STORE } from './money-rows';

export interface GivenExpense {
  readonly schedule?: Schedule;
  readonly category?: string;
  readonly storeId?: string;
  readonly productId?: number;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly amounts?: readonly { readonly validFrom: string; readonly amount: number; readonly createdAt?: string }[];
  readonly entries?: readonly { readonly dueOn: string; readonly amount: number; readonly createdAt?: string }[];
  readonly changes?: readonly { readonly kind: string; readonly fromDay: string; readonly createdAt: string }[];
}

export interface GivenSalary {
  readonly dueOn: string;
  readonly amount: number;
  readonly createdAt?: string;
}

export interface GivenSpend {
  readonly currency?: string;
  readonly spentOn: string;
  readonly amount: number;
  readonly corrections?: readonly { readonly amount: number; readonly createdAt?: string }[];
  readonly storeId?: string;
  readonly productId?: number;
  readonly adId?: string;
  readonly createdAt?: string;
}

export interface GivenRate {
  readonly currency?: string;
  readonly validFrom: string;
  readonly dzdPer100: number;
  readonly createdAt?: string;
}

export interface GivenCosts {
  readonly expenses?: readonly GivenExpense[];
  readonly salaries?: readonly GivenSalary[];
  readonly spends?: readonly GivenSpend[];
  readonly rates?: readonly GivenRate[];
}

const numbered = <T>(rows: readonly T[]) => rows.map((row, index) => ({ row, id: String(index + 1) }));
const within = <T>(ownerId: string, rows: readonly T[] = []) =>
  rows.map((row, index) => ({ createdAt: IN_TIME, ...row, id: `${ownerId}0${String(index)}` }));

function expenseRows(expenses: readonly GivenExpense[], businessId: string) {
  const all = numbered(expenses);
  return {
    expense: all.map(({ row, id }) => ({
      ...{ businessId, id, schedule: row.schedule ?? 'monthly', category: row.category ?? 'rent' },
      ...{ storeId: row.storeId ?? null, productId: row.productId ?? null },
      ...{ startsOn: row.startsOn ?? '2026-01-01', endsOn: row.endsOn ?? null },
    })),
    expense_amount: all.flatMap(({ row, id: expenseId }) =>
      within(expenseId, row.amounts).map((amount) => ({ businessId, expenseId, ...amount })),
    ),
    expense_change: all.flatMap(({ row, id: expenseId }) =>
      within(expenseId, row.changes).map((change) => ({ businessId, expenseId, ...change })),
    ),
    expense_entry: all.flatMap(({ row, id: expenseId }) =>
      within(expenseId, row.entries).map((entry) => ({ businessId, expenseId, ...entry })),
    ),
  };
}

export function costRows(
  { expenses = [], salaries = [], spends = [], rates = [] }: GivenCosts,
  businessId = BUSINESS,
): GivenRows {
  const costs = expenseRows(expenses, businessId);
  const paid = within('90', salaries).map((salary) => ({ businessId, salaryPaymentId: salary.id, ...salary }));
  return {
    ...costs,
    expense_entry: [...costs.expense_entry, ...paid],
    ad_spend: numbered(spends).flatMap(({ row: { corrections, ...spend }, id }) => {
      const own = { businessId, platform: 'facebook', currency: 'DZD', createdAt: IN_TIME, ...spend };
      return [{ ...own, id }, ...within(id, corrections).map((correction) => ({ ...own, ...correction, aboutId: id }))];
    }),
    exchange_rate: within('1', rates).map((rate) => ({ businessId, currency: 'USD', ...rate })),
  };
}

export interface GivenReached {
  readonly at?: string;
  readonly storeId?: string;
  readonly products?: readonly number[];
  readonly order?: object;
}

export function reachedRows(orders: readonly GivenReached[], businessId = BUSINESS): GivenRows {
  const all = numbered(orders);
  return {
    cod_order: all.map(({ row: { at = '2026-12-10T10:00:00.000Z', storeId = STORE, order }, id }) => ({
      ...{ businessId, storeId, id, status: 'Delivered', deliveredAt: at, statusSince: at, ...order },
    })),
    cod_order_item: all.flatMap(({ row: { storeId = STORE, products = [3] }, id: codOrderId }) =>
      products.map((productId, index) => ({
        ...{ businessId, storeId, id: `${codOrderId}0${String(index)}`, codOrderId, productId },
        ...{ variantId: 7, quantity: 1, totalPrice: 1_000 },
      })),
    ),
    cod_order_item_component: [],
  };
}
