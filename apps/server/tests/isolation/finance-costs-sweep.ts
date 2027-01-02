import { randomUUID } from 'node:crypto';
import { BUSINESS_TIME_ZONE, dayOf, FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R } from '@cod/shared';
import type { CarrierCall, Refusal, SweptCarrierRoute } from './carriers-sweep';
import type { FinanceRows } from './finance-rows';

type Route = SweptCarrierRoute<FinanceRows>;
type Foreign = Route['foreign'][number];

const NEEDS_EVERY_STORE: Refusal = { status: 403, code: 'FORBIDDEN' };
const notFound = (code: string): Refusal => ({ status: 404, code });

export const SWEPT_DAY = dayOf(new Date(), BUSINESS_TIME_ZONE);

const posting = (path: string, body: Readonly<Record<string, unknown>>): CarrierCall => ({
  path,
  body: { ...body, idempotencyKey: randomUUID() },
});

const reading = (route: string, path = route): Route => ({
  ...{ method: 'GET', route, call: () => ({ path }), foreign: [], secondStoreMember: NEEDS_EVERY_STORE },
});

const writing = (method: Route['method'], route: string, call: Route['call'], foreign: readonly Foreign[]): Route => ({
  method,
  route,
  call,
  foreign,
  secondStoreMember: NEEDS_EVERY_STORE,
});

const addExpense = (named: Readonly<Record<string, string>>): CarrierCall =>
  posting(R.expenses, {
    ...{ schedule: 'once', category: 'rent', name: 'Swept', amount: 1, startsOn: SWEPT_DAY },
    ...named,
  });

const changeExpense = (expenseId: string, walletId: string): CarrierCall =>
  posting(R.expense.replace(':id', expenseId), { name: 'Taken over', walletId });

const recordAdSpend = (named: Readonly<Record<string, string>>): CarrierCall =>
  posting(R.adSpend, { platform: 'meta', currency: 'DZD', amount: 1, spentOn: SWEPT_DAY, ...named });

const adsOfProduct = (productId: string): CarrierCall => ({ path: `${R.adsOfProduct}?productId=${productId}` });

const costProducts = (storeId: string): CarrierCall => ({ path: `${R.costProducts}?storeId=${storeId}&limit=100` });

const setRate = (named: Readonly<Record<string, string>> = {}): CarrierCall =>
  posting(R.exchangeRates, { currency: 'EUR', dzdPer100: 1, validFrom: SWEPT_DAY, ...named });

const inStoreFrom = (call: (named: Readonly<Record<string, string>>) => CarrierCall): readonly Foreign[] => [
  {
    label: 'for their store',
    call: (_own, { storeId }) => call({ storeId }),
    refusal: notFound(C.STORE_NOT_FOUND),
  },
  {
    label: 'from their wallet',
    call: (_own, { walletId }) => call({ walletId }),
    refusal: notFound(C.WALLET_NOT_FOUND),
  },
];

const byId = (
  route: string,
  key: 'expenseId' | 'expenseEntryId' | 'salaryEntryId' | 'adSpendId',
  body: Readonly<Record<string, unknown>>,
  code: string,
): Route => {
  const call = (rows: FinanceRows): CarrierCall => posting(route.replace(':id', rows[key]), body);
  return writing('POST', route, call, [
    { label: 'theirs', call: (_own, theirs) => call(theirs), refusal: notFound(code) },
  ]);
};

const RIGHT_AMOUNT = { amount: 0, note: 'never spent' } as const;

export const COST_SWEEP: readonly Route[] = [
  {
    method: 'GET',
    route: R.costProducts,
    call: ({ storeId }) => costProducts(storeId),
    foreign: [
      {
        label: 'of their store',
        call: (_own, { storeId }) => costProducts(storeId),
        refusal: notFound(C.STORE_NOT_FOUND),
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  reading(R.expenses),
  writing('POST', R.expenses, ({ storeId, walletId }) => addExpense({ storeId, walletId }), inStoreFrom(addExpense)),
  writing('PATCH', R.expense, ({ expenseId, walletId }) => changeExpense(expenseId, walletId), [
    {
      label: 'their cost',
      call: (own, { expenseId }) => changeExpense(expenseId, own.walletId),
      refusal: notFound(C.EXPENSE_NOT_FOUND),
    },
  ]),
  byId(R.expenseStop, 'expenseId', { endsOn: SWEPT_DAY }, C.EXPENSE_NOT_FOUND),
  {
    method: 'GET',
    route: R.expenseEntries,
    call: () => ({ path: R.expenseEntries }),
    foreign: [
      {
        label: 'of their cost',
        call: (_own, { expenseId }) => ({ path: `${R.expenseEntries}?expenseId=${expenseId}` }),
        refusal: notFound(C.EXPENSE_NOT_FOUND),
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  byId(R.expenseCorrection, 'expenseEntryId', RIGHT_AMOUNT, C.EXPENSE_ENTRY_NOT_FOUND),
  reading(R.salaries, `${R.salaries}?month=${SWEPT_DAY.slice(0, 'YYYY-MM'.length)}`),
  byId(R.salaryCorrection, 'salaryEntryId', RIGHT_AMOUNT, C.EXPENSE_ENTRY_NOT_FOUND),
  reading(R.adSpend),
  writing(
    'POST',
    R.adSpend,
    ({ storeId, walletId }) => recordAdSpend({ storeId, walletId }),
    inStoreFrom(recordAdSpend),
  ),
  {
    method: 'GET',
    route: R.adsOfProduct,
    call: ({ productId }) => adsOfProduct(productId),
    foreign: [
      {
        label: 'of their product',
        call: (_own, { productId }) => adsOfProduct(productId),
        refusal: notFound(C.PRODUCT_NOT_FOUND),
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  byId(R.adSpendCorrection, 'adSpendId', RIGHT_AMOUNT, C.AD_SPEND_NOT_FOUND),
  reading(R.exchangeRates),
  writing('PUT', R.fixedCosts, () => ({ path: R.fixedCosts, body: { none: false } }), [
    {
      label: 'their business named in the body',
      call: (_own, { businessId }) => ({ path: R.fixedCosts, body: { none: false, businessId } }),
      refusal: { status: 422, code: C.INVALID_INPUT },
    },
  ]),
  writing('POST', R.exchangeRates, () => setRate(), [
    {
      label: 'their business named in the body',
      call: (_own, { businessId }) => setRate({ businessId }),
      refusal: { status: 422, code: C.INVALID_INPUT },
    },
  ]),
];
