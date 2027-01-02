import type { ProfitLineKey } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { costLinesSql } from '../../index';
import { costRows, type GivenCosts, type GivenExpense, type GivenReached, reachedRows } from '../fakes/cost-rows';
import { BEFORE, BUSINESS, FROM, OTHER_BUSINESS, OTHER_STORE, STORE, together } from '../fakes/money-rows';
import { financeKit } from './finance-kit';

const kit = financeKit(1009);
const SQL = costLinesSql({ business: '$1', from: '$2', before: '$3' });

interface Line {
  readonly line: ProfitLineKey;
  readonly storeId: string | null;
  readonly codOrderId: string | null;
  readonly productId: string | null;
  readonly adId: string | null;
  readonly day: string;
  readonly amount: string;
  readonly splitBy: string | null;
  readonly detail: string;
  readonly isUnknown: boolean;
}

describe('what a business spent', () => {
  const linesIn = (given: GivenRows) => overRows(kit.sql)<Line>(SQL, [BUSINESS, FROM, BEFORE], given);
  const linesOf = (costs: GivenCosts, orders: readonly GivenReached[] = []) =>
    linesIn(together(costRows(costs), reachedRows(orders)));
  const told = async (...given: Parameters<typeof linesOf>): Promise<[string, number][]> =>
    (await linesOf(...given))
      .map(({ day, amount }): [string, number] => [day, Number(amount)])
      .sort((one, other) => one.join().localeCompare(other.join()));

  it('a booked cost counts on the day it was due with its correction, and keeps what it is for', async () => {
    const entries = [
      { dueOn: '2026-12-01', amount: 20_000 },
      { dueOn: '2026-12-01', amount: -2_000, createdAt: '2027-01-05T10:00:00.000Z' },
      { dueOn: '2026-11-30', amount: 20_000 },
      { dueOn: '2027-01-01', amount: 20_000 },
    ];
    const lines = await linesOf({ expenses: [{ entries, category: 'packaging', storeId: STORE, productId: 3 }] });

    const common = { line: 'expenses', day: '2026-12-01', storeId: STORE, productId: '3', detail: 'packaging' };
    expect(lines).toHaveLength(2);
    expect(lines).toMatchObject([
      { ...common, amount: '-20000', codOrderId: null, splitBy: null },
      { ...common, amount: '2000' },
    ]);
  });

  it('a salary is a cost of the business, less what was corrected, and names nobody', async () => {
    const lines = await linesOf({
      salaries: [
        { dueOn: '2026-12-31', amount: 30_000 },
        { dueOn: '2026-12-31', amount: -30_000 },
        { dueOn: '2027-01-01', amount: 9 },
      ],
    });

    const common = { line: 'expenses', day: '2026-12-31', storeId: null, productId: null, detail: 'salaries' };
    expect(lines).toHaveLength(2);
    expect(lines).toMatchObject([
      { ...common, amount: '-30000' },
      { ...common, amount: '30000' },
    ]);
  });

  const PER_ORDER: GivenExpense = {
    ...{ schedule: 'per-order', category: 'packaging', startsOn: '2026-12-10' },
    amounts: [
      { validFrom: '2026-12-10', amount: 50 },
      { validFrom: '2026-12-20', amount: 70 },
      { validFrom: '2026-12-20', amount: 60 },
    ],
  };
  const on = (day: string, more: GivenReached = {}): GivenReached => ({ at: `${day}T10:00:00.000Z`, ...more });
  const MARKED = { deliveredAt: null, statusSince: '2026-12-11T10:00:00.000Z' };

  it('a cost per order counts on each order that reached its buyer, at the amount of that day', async () => {
    const orders = [on('2026-12-09'), on('2026-12-10'), on('2026-12-19'), on('2026-12-20')];

    expect(await told({ expenses: [PER_ORDER] }, orders)).toEqual([
      ['2026-12-10', -50],
      ['2026-12-19', -50],
      ['2026-12-20', -60],
    ]);
    expect(await told({ expenses: [{ ...PER_ORDER, endsOn: '2026-12-10' }] }, orders)).toEqual([['2026-12-10', -50]]);
    expect(await told({ expenses: [{ ...PER_ORDER, endsOn: '2026-12-09' }] }, orders)).toEqual([]);
  });

  it.each<[string, object, readonly [string, number][]]>([
    ['marked Delivered by hand', MARKED, [['2026-12-11', -50]]],
    ['delivered, whose goods came back since', { returnedAt: '2026-12-15T10:00:00.000Z' }, [['2026-12-10', -50]]],
    ['an exchange', { exchangeOfOrderId: '9', exchangeCredit: 1_000 }, [['2026-12-10', -50]]],
    ['on its way', { status: 'Shipped', deliveredAt: null }, []],
    ['back with cash', { status: 'Returned', deliveredAt: null, returnedAt: '2026-12-10T10:00:00.000Z' }, []],
    ['lost', { status: 'Returned', deliveredAt: null, lostAt: '2026-12-10T10:00:00.000Z' }, []],
  ])('a cost per order on one that is %s', async (_case, order, lines) => {
    expect(await told({ expenses: [PER_ORDER] }, [on('2026-12-10', { order })])).toEqual(lines);
  });

  it('a cost per order counts in the store of the order, and one for a store or a product only there, once', async () => {
    const orders = [
      on('2026-12-10', { products: [3, 3, 4] }),
      on('2026-12-10', { products: [4] }),
      on('2026-12-10', { storeId: OTHER_STORE, products: [4] }),
    ];
    const where = async (scope: object) =>
      (await linesOf({ expenses: [{ ...PER_ORDER, ...scope }] }, orders))
        .map(({ storeId, codOrderId, productId, splitBy }) => [storeId, codOrderId, productId, splitBy])
        .sort();

    expect(await where({})).toEqual([
      [STORE, '1', null, 'ordered'],
      [STORE, '2', null, 'ordered'],
      [OTHER_STORE, '3', null, 'ordered'],
    ]);
    expect(await where({ storeId: OTHER_STORE })).toEqual([[OTHER_STORE, '3', null, 'ordered']]);
    expect(await where({ storeId: STORE, productId: 3 })).toEqual([[STORE, '1', '3', 'ordered']]);
  });

  const RATES = [
    { validFrom: '2026-12-01', dzdPer100: 20_000 },
    { validFrom: '2026-12-05', dzdPer100: 24_000 },
    { validFrom: '2026-12-05', dzdPer100: 24_550 },
    { validFrom: '2026-12-20', dzdPer100: 30_000 },
  ];

  it('ad spend is converted once, after its corrections, at the last rate given for its day', async () => {
    const usd = (spentOn: string, amount: number, ...corrections: readonly number[]) => ({
      ...{ currency: 'USD', spentOn, amount, corrections: corrections.map((corrected) => ({ amount: corrected })) },
    });

    expect(await told({ rates: RATES, spends: [usd('2026-12-10', 10_050)] })).toEqual([['2026-12-10', -24_673]]);
    expect(await told({ rates: RATES, spends: [usd('2026-12-04', 10_050)] })).toEqual([['2026-12-04', -20_100]]);
    expect(await told({ rates: RATES, spends: [usd('2026-12-10', 100, -50)] })).toEqual([['2026-12-10', -123]]);
    expect(await told({ rates: RATES, spends: [usd('2026-12-10', 100, -50, -50)] })).toEqual([['2026-12-10', 0]]);
    expect(await told({ rates: RATES, spends: [usd('2026-11-30', 100), usd('2027-01-01', 100)] })).toEqual([]);
  });

  it('ad spend in dinars stays as it is, with the product, the ad and the platform it was for', async () => {
    const spend = { spentOn: '2026-12-10', amount: 2_000, storeId: STORE, productId: 3, adId: 'summer sale' };

    expect(await linesOf({ rates: RATES, spends: [spend] })).toMatchObject([
      {
        ...{ line: 'ad-spend', day: '2026-12-10', amount: '-2000', storeId: STORE, productId: '3' },
        ...{ adId: 'summer sale', detail: 'facebook', isUnknown: false },
      },
    ]);
  });

  it("holds nothing of another business's with the same ids, also no rate and no amount of theirs", async () => {
    const costs: GivenCosts = {
      expenses: [{ entries: [{ dueOn: '2026-12-01', amount: 20_000 }] }, PER_ORDER],
      salaries: [{ dueOn: '2026-12-31', amount: 30_000 }],
      spends: [{ currency: 'USD', spentOn: '2026-12-10', amount: 100 }],
      rates: RATES,
    };
    const dearer: GivenCosts = {
      ...costs,
      expenses: [{}, { ...PER_ORDER, amounts: [{ validFrom: '2026-12-10', amount: 99 }] }],
      rates: [{ validFrom: '2026-12-09', dzdPer100: 99_999 }],
    };
    const rowsOf = (given: GivenCosts, business?: string) =>
      together(costRows(given, business), reachedRows([on('2026-12-10')], business));
    const ours = await linesIn(rowsOf(costs));

    expect(ours).toHaveLength(4);
    expect(await linesIn(rowsOf(costs, OTHER_BUSINESS))).toEqual([]);
    expect(await linesIn(together(rowsOf(costs), rowsOf(dearer, OTHER_BUSINESS)))).toEqual(ours);
  });
});
