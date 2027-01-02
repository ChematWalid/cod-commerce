import {
  adSpendBodySchema,
  exchangeRateBodySchema,
  expenseChangeBodySchema,
  expenseStopBodySchema,
  type ExpenseView,
  FINANCE_ERROR_CODES,
  FINANCE_KEYS_OF as K,
  newExpenseBodySchema,
  platformLabelOf,
  type WalletView,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { costAccessOf, costsTabsFor } from '../../dashboard/costs/model/access';
import { emptyAdSpendOn, isRateMissing, readAdSpend } from '../../dashboard/costs/model/ad-spend-form';
import { bookedRowsOf, correctionIdOf } from '../../dashboard/costs/model/booked-view';
import {
  correctAdSpendOf,
  correctCostOf,
  type CostChange,
  costActionsOf,
  costSpecOf,
} from '../../dashboard/costs/model/cost-entries';
import { FOR_THE_BUSINESS, pickedFor } from '../../dashboard/costs/model/cost-for';
import { earliestStartOf, emptyCostOn, paymentsBookedNow, readCost } from '../../dashboard/costs/model/cost-form';
import { dayParamsOf, isDaysNarrowed, parseCostsSearch } from '../../dashboard/costs/model/costs-search';
import { payingOf } from '../../dashboard/costs/model/paying';
import { earliestRateDay, rateTextOf, readRate } from '../../dashboard/costs/model/rate-form';
import { type EntryForm, firstForm, NO_WALLET, readEntry, walletChoicesOf } from '../../dashboard/model/entry';
import { FinanceApiError } from '../../dashboard/model/errors';

const TODAY = '2027-01-15';
const ONCE = { idempotencyKey: '5f0c7a52-6a51-4a0e-9a8e-3f1f0a0d9b11' };
const holding = (...keys: string[]) => costAccessOf(new Set(keys));
const OWNER = holding(...Object.values(K));

const wallet = (id: string, change: Partial<WalletView> = {}): WalletView => ({
  ...{ id, name: `W${id}`, currency: 'DZD', isDefault: false, isArchived: false },
  ...change,
});
const WALLETS = [
  wallet('1', { isArchived: true }),
  wallet('2', { currency: 'USD' }),
  wallet('3'),
  wallet('4', { isDefault: true }),
];

const rent = (change: Partial<ExpenseView> = {}): ExpenseView => ({
  ...{ id: '9', schedule: 'monthly', category: 'rent', name: 'Shop rent', storeId: null, productId: null },
  productName: null,
  ...{ walletId: '4', startsOn: '2026-12-01', nextDueOn: '2027-02-01', endsOn: null, isEnded: false, amount: 20_000 },
  amounts: [{ amount: 20_000, validFrom: '2026-12-01' }],
  ...change,
});
const PER_ORDER = { schedule: 'per-order', walletId: null, nextDueOn: null } as const;

const writeOf = (action: CostChange, cost: ExpenseView, change: Partial<EntryForm> = {}) => {
  const spec = costSpecOf(action, cost, { today: TODAY, mayChangePast: false });
  const form = { ...firstForm(spec.fields, new Date()), ...change };
  const { entry, problems } = readEntry(spec.fields, form, walletChoicesOf(spec.fields, form, WALLETS));
  return { ...spec.write(entry), problems, fields: spec.fields };
};

describe('what a member may open on the costs page', () => {
  it('asks each tab for its own key, and rates for the one of ad spend', () => {
    const open = [holding(K.viewExpenses), holding(K.addExpenses), holding(K.viewAdSpend), holding(K.recordAdSpend)];

    expect(open.map(costsTabsFor)).toEqual([['costs'], ['costs'], ['ad-spend', 'rates'], ['ad-spend']]);
    expect(costsTabsFor(holding())).toEqual([]);
  });

  it('opens no correction without the view it needs, and salaries only with their own key', () => {
    const blind = holding(K.correctExpenses, K.editExpenses, K.correctAdSpend, K.editRates, K.viewSalaries);

    expect(Object.values(blind)).not.toContain(true);
    expect(holding(K.viewExpenses, K.correctExpenses)).toMatchObject({ correctsCosts: true, correctsSalaries: false });
  });

  it('reads the names of wallets with any key that opens them', () => {
    expect([holding(K.recordEntries), holding(K.viewExpenses)].map(({ namesWallets }) => namesWallets)).toEqual([
      true,
      false,
    ]);
  });
});

describe('what may be changed of a cost', () => {
  it('offers the owner everything of a running cost, and of an ended one only its name and category', () => {
    expect(costActionsOf(rent(), OWNER, TODAY)).toEqual(['history', 'rename', 'amount', 'wallet', 'category', 'stop']);
    expect(costActionsOf(rent({ isEnded: true, nextDueOn: null }), OWNER, TODAY)).toEqual([
      'history',
      'rename',
      'category',
    ]);
  });

  it('leaves money alone for who may not take it out of a wallet', () => {
    const editor = holding(K.viewExpenses, K.editExpenses);

    expect(costActionsOf(rent(), editor, TODAY)).toEqual(['history', 'rename']);
    expect(costActionsOf(rent({ walletId: null }), editor, TODAY)).toEqual(['history', 'rename', 'amount', 'stop']);
  });

  it('gives a category that was never counted to who edits, and later only to who corrects', () => {
    const editor = holding(K.viewExpenses, K.editExpenses);
    const notYet = rent({ startsOn: '2027-02-01' });

    expect(costActionsOf(notYet, editor, TODAY)).toContain('category');
    expect(costActionsOf(rent({ ...PER_ORDER }), editor, TODAY)).not.toContain('category');
  });

  it('shows its history to everybody who sees it, except of a cost per order, which books nothing', () => {
    const reader = holding(K.viewExpenses);

    expect(costActionsOf(rent(), reader, TODAY)).toEqual(['history']);
    expect(costActionsOf(rent({ ...PER_ORDER }), reader, TODAY)).toEqual([]);
  });

  it('offers no wallet for a cost per order', () => {
    expect(costActionsOf(rent({ ...PER_ORDER }), OWNER, TODAY)).not.toContain('wallet');
  });

  it('sends what the server reads, and nothing that was not asked', () => {
    const changes = [
      writeOf('rename', rent(), { name: 'Depot' }),
      writeOf('amount', rent(), { amount: '25 000' }),
      writeOf('wallet', rent(), { walletId: NO_WALLET }),
      writeOf('category', rent(), { category: 'other' }),
    ].map(({ body }) => body);

    expect(changes).toEqual([
      { name: 'Depot' },
      { amount: 25_000, validFrom: '2027-02-01' },
      { walletId: null },
      { category: 'other' },
    ]);
    for (const body of changes) expect(expenseChangeBodySchema.safeParse({ ...body, ...ONCE }).success).toBe(true);
  });

  it('starts on the wallet it has, and on today for its last day', () => {
    const stop = writeOf('stop', rent());

    expect(writeOf('wallet', rent({ walletId: '3' })).body).toEqual({ walletId: '3' });
    expect(writeOf('wallet', rent({ walletId: null })).body).toEqual({ walletId: null });
    expect([stop.path, stop.body]).toEqual(['/expenses/9/stop', { endsOn: TODAY }]);
    expect(expenseStopBodySchema.safeParse({ ...stop.body, ...ONCE }).success).toBe(true);
  });

  it('lets a cost per order change from a past day only for who corrects', () => {
    const cost = rent({ ...PER_ORDER });
    const minOf = (mayChangePast: boolean) => costSpecOf('amount', cost, { today: TODAY, mayChangePast }).fields.day;

    expect([minOf(false)?.min, minOf(true)?.min, minOf(true)?.initial]).toEqual([TODAY, cost.startsOn, TODAY]);
  });
});

describe('a new cost', () => {
  const typed = { ...emptyCostOn(TODAY), name: ' Rent ', category: 'rent', amount: '20000' };

  it('is sent as the server reads it', () => {
    const costFor = pickedFor(FOR_THE_BUSINESS, { id: '12', title: 'Watch', storeId: '7' });
    const { body, problems } = readCost({ ...typed, costFor }, '4');

    expect(problems).toEqual({});
    expect(body).toEqual({
      ...{ schedule: 'monthly', category: 'rent', name: 'Rent', amount: 20_000, startsOn: TODAY },
      ...{ storeId: '7', productId: '12', walletId: '4' },
    });
    expect(newExpenseBodySchema.safeParse({ ...body, ...ONCE }).success).toBe(true);
  });

  it('never sends a wallet for a cost per order', () => {
    const { body, problems } = readCost({ ...typed, schedule: 'per-order' }, '4');

    expect([body, problems]).toEqual([expect.not.objectContaining({ walletId: '4' }), {}]);
  });

  it('says what is missing, and waits for the wallets instead of saving without one', () => {
    expect(readCost({ ...emptyCostOn(''), amount: '12.5' }, undefined).problems).toEqual({
      ...{ name: 'finance.name-needed', category: 'finance.category-needed', amount: 'finance.amount-invalid' },
      ...{ startsOn: 'finance.day-needed', wallet: 'finance.wallet-needed' },
    });
  });

  it.each([
    ['monthly', '2026-11-15', 3],
    ['monthly', '2027-02-01', 0],
    ['once', '2027-01-15', 1],
    ['weekly', '2027-01-01', 3],
    ['per-order', '2026-11-15', 0],
    ['weekly', '0001-01-01', 0],
  ] as const)('%s from %s records %i payments now', (schedule, startsOn, count) => {
    expect(paymentsBookedNow({ ...typed, schedule, startsOn }, TODAY)).toBe(count);
  });

  it('starts a cost per order in the past only for who corrects', () => {
    expect([earliestStartOf('per-order', TODAY, false), earliestStartOf('per-order', TODAY, true)]).toEqual([
      TODAY,
      '2026-01-14',
    ]);
  });
});

describe('the wallet something is paid from', () => {
  it('is an open one of its currency, the main one first', () => {
    expect(payingOf(WALLETS, 'DZD', '')).toMatchObject({ chosen: '4', walletId: '4' });
    expect(payingOf(WALLETS, 'USD', '').walletId).toBe('2');
    expect(payingOf(WALLETS, 'DZD', NO_WALLET).walletId).toBeNull();
  });

  it('is none where no wallet has the currency, and unknown while they load', () => {
    expect(payingOf(WALLETS, 'EUR', '')).toMatchObject({ chosen: NO_WALLET, walletId: null });
    expect(payingOf(undefined, 'DZD', '').walletId).toBeUndefined();
  });
});

describe('money spent on ads', () => {
  const typed = { ...emptyAdSpendOn(TODAY), amount: '12.50', currency: 'USD', adId: '238' } as const;

  it('is sent in the smallest unit of its currency, with an ad only beside its product', () => {
    const costFor = pickedFor(FOR_THE_BUSINESS, { id: '12', title: 'Watch', storeId: '7' });
    const withProduct = readAdSpend({ ...typed, costFor }, '2').body;

    expect(withProduct).toMatchObject({ amount: 1_250, currency: 'USD', productId: '12', adId: '238', walletId: '2' });
    expect(readAdSpend(typed, null).body).not.toHaveProperty('adId');
    for (const body of [withProduct, readAdSpend(typed, null).body]) {
      expect(adSpendBodySchema.safeParse({ ...body, ...ONCE }).success).toBe(true);
    }
  });

  it('asks for a rate only when the server says that one is missing', () => {
    const errors = [FINANCE_ERROR_CODES.RATE_MISSING, FINANCE_ERROR_CODES.CONFLICT].map(
      (code) => new FinanceApiError(422, code),
    );

    expect([...errors, null].map(isRateMissing)).toEqual([true, false, false]);
  });

  it('names a platform in both languages', () => {
    expect([platformLabelOf('tiktok', 'en'), platformLabelOf('tiktok', 'ar')]).toEqual(['TikTok', 'تيك توك']);
  });
});

describe('an exchange rate', () => {
  it('is typed for one unit and sent for a hundred', () => {
    const { write, problems } = readRate({ currency: 'USD', rate: '245,5', validFrom: TODAY });

    expect([write.body, problems]).toEqual([{ currency: 'USD', dzdPer100: 24_550, validFrom: TODAY }, {}]);
    expect(exchangeRateBodySchema.safeParse({ ...write.body, ...ONCE }).success).toBe(true);
    expect(rateTextOf(24_550, 'en')).toBe('245.50');
  });

  it.each(['', '0', 'x'])('is asked for again when it reads %j', (rate) => {
    expect(readRate({ currency: 'EUR', rate, validFrom: '' }).problems).toEqual({
      ...{ rate: 'finance.rate-needed', validFrom: 'finance.day-needed' },
    });
  });

  it('may start in the past when it is the first of its currency, or for who corrects', () => {
    const rates = [{ currency: 'USD' }] as const;
    const dayOf = (currency: 'USD' | 'EUR', mayChangePast: boolean) =>
      earliestRateDay(currency, rates, { today: TODAY, mayChangePast });

    expect([dayOf('USD', false), dayOf('USD', true), dayOf('EUR', false)]).toEqual([TODAY, undefined, undefined]);
  });
});

describe('a correction', () => {
  it('starts from what stands now, in its currency, and needs a note', () => {
    const cost = correctCostOf({ id: '5', amount: 20_000 }, 'Rent');
    const spend = correctAdSpendOf('USD')({ id: '6', amount: 1_250 }, 'TikTok');

    expect([cost.fields.amount?.initial, spend.fields.amount?.initial]).toEqual(['20000', '12.50']);
    expect([cost.fields.note, cost.fields.amount?.mayBeZero]).toEqual(['needed', true]);
  });

  it('says whether it added or took off', () => {
    expect([500, -2_000].map((amount) => correctionIdOf({ amount }))).toEqual([
      'finance.correction-added',
      'finance.correction-taken-off',
    ]);
  });
});

it('gives the salaries of a month a place of their own in the list', () => {
  const month = { kind: 'salaries', category: 'salaries', month: '2027-01', amount: 90_000 } as const;

  expect(bookedRowsOf([month])).toEqual([{ ...month, id: '2027-01' }]);
});

it('keeps the tab, the days and the open form of the costs page in its address, and nothing else', () => {
  const raw = { tab: 'ad-spend', from: '2027-01-01', to: 'soon', add: 'cost', more: 1 };

  expect(parseCostsSearch(raw)).toEqual({ tab: 'ad-spend', from: '2027-01-01', add: 'cost' });
  expect(dayParamsOf(parseCostsSearch(raw))).toEqual({ from: '2027-01-01' });
  expect([isDaysNarrowed(parseCostsSearch(raw)), isDaysNarrowed({ tab: 'costs' })]).toEqual([true, false]);
});
