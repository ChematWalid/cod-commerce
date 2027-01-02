import {
  FINANCE_KEYS_OF as K,
  type PnlDay,
  type PnlGroup,
  PROFIT_CHANGE_KINDS,
  type ProfitChangeView,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { reportAccessOf } from '../../dashboard/model/access';
import { buyPricesPlaceOf, unpricedWordsOf } from '../../dashboard/model/buy-prices';
import { listedChangesOf, placeOfChange } from '../../dashboard/model/changes';
import { CHART_HEIGHT, dayChartOf, hasMovement, isPerWeek, stepsOf } from '../../dashboard/model/day-chart';
import { parseReportSearch, reportParamsOf, withDays } from '../../dashboard/model/report-search';
import {
  barWidthOf,
  categoryNameOf,
  flowTextOf,
  netSentenceIdOf,
  partsShown,
  waterfallOf,
} from '../../dashboard/model/report-view';

const TODAY = '2027-01-15';
const holding = (...keys: string[]) => reportAccessOf(new Set(keys));

const day = (at: number, change: Partial<PnlDay> = {}): PnlDay => ({
  ...{ day: new Date(Date.UTC(2026, 0, 1 + at)).toISOString().slice(0, 10), collected: 0, costs: 0, net: 0 },
  ...change,
});

const change = (kind: ProfitChangeView['kind']): ProfitChangeView => ({
  ...{ kind, storeId: null, day: '2026-12-30', recordedAt: '2027-01-02T09:00:00Z', codOrderId: null },
  ...{ orderNumber: null, expenseId: null, adSpendId: null, rateId: null },
});

describe('the days and the store in the address', () => {
  it('open on this month, and ask the API for its days up to today', () => {
    expect(reportParamsOf(parseReportSearch({}), TODAY)).toEqual({ from: '2027-01-01', to: TODAY });
  });

  it('ask for a store only when one is chosen, and forget what no address may hold', () => {
    const search = parseReportSearch({ days: 'last-month', store: '12', from: 'soon', tab: 'x' });

    expect(search).toEqual({ days: 'last-month', store: '12' });
    expect(reportParamsOf(search, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31', storeId: '12' });
    expect(parseReportSearch({ days: 'ever', store: '0' })).toEqual({});
  });

  it('start chosen days from those on the screen, and drop them for a preset', () => {
    const custom = withDays('custom', { days: 'last-month' }, TODAY);

    expect(custom).toEqual({ days: 'custom', from: '2026-12-01', to: '2026-12-31' });
    expect(withDays('today', custom, TODAY)).toEqual({ days: 'today', from: undefined, to: undefined });
  });

  it('ask for nothing while the chosen days are no range', () => {
    const between = (from?: string, to?: string) =>
      reportParamsOf({ days: 'custom', ...(from && { from }), ...(to && { to }) }, TODAY);

    expect(between('2026-01-01', '2027-01-01')).not.toBeNull();
    expect([between(), between('2026-01-02', '2026-01-01'), between('2026-01-01', '2027-01-02')]).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe('the figures of the report', () => {
  const goods: PnlGroup = {
    ...{ key: 'goods', amount: -50, percent: -5 },
    parts: [
      { line: 'goods-cost', amount: -50 },
      { line: 'goods-lost', amount: 0 },
    ],
  };
  const expenses: PnlGroup = { key: 'expenses', amount: -9, percent: null, parts: [{ line: 'expenses', amount: -9 }] };

  it('say a loss in words, and that it can only be worse while something is missing', () => {
    expect([netSentenceIdOf(5, 0), netSentenceIdOf(5, 2), netSentenceIdOf(-5, 0), netSentenceIdOf(-5, 1)]).toEqual([
      'profit.exactly',
      'profit.at-most',
      'profit.loss-of',
      'profit.loss-at-least',
    ]);
  });

  it('put ads and other costs after the gross profit', () => {
    const { toGross, toNet } = waterfallOf([goods, expenses]);

    expect([toGross.map(({ key }) => key), toNet.map(({ key }) => key)]).toEqual([['goods'], ['expenses']]);
  });

  it('open a group on what moved, and never one that only repeats itself', () => {
    const categories = [{ key: 'rent', amount: -9 }];
    const named = { ...expenses, parts: [{ line: 'expenses', amount: -9, categories }] } as const;

    expect(partsShown(goods).map(({ line }) => line)).toEqual(['goods-cost']);
    expect(partsShown(expenses)).toEqual([]);
    expect(partsShown(named)).toHaveLength(1);
  });

  it('show on which side of 0 an amount is, and no side for 0', () => {
    expect([1_500, -1_500, 0].map((amount) => flowTextOf(amount, 'en').charAt(0))).toEqual([
      '+',
      '−',
      flowTextOf(0, 'en').charAt(0),
    ]);
    expect(flowTextOf(0, 'en')).not.toMatch(/[+−]/);
  });

  it('never draw a bar outside its row, nor one without a percentage', () => {
    expect([-45, 250, null].map(barWidthOf)).toEqual([45, 100, 0]);
  });

  it('name categories and platforms in the language of the reader', () => {
    expect([categoryNameOf('expenses', 'rent', 'en'), categoryNameOf('ad-spend', 'tiktok', 'ar')]).toEqual([
      'Rent',
      'تيك توك',
    ]);
  });
});

describe('the days as a chart', () => {
  it('stay days up to 92, and become weeks above, with nothing lost', () => {
    const days = Array.from({ length: 93 }, (_, at) => day(at, { collected: 10, costs: 4, net: 6 }));
    const weeks = stepsOf(days);

    expect([isPerWeek(days.slice(1)), isPerWeek(days)]).toEqual([false, true]);
    expect(stepsOf(days.slice(1))).toHaveLength(92);
    expect(weeks).toHaveLength(14);
    expect(weeks[0]).toEqual({ from: '2026-01-01', to: '2026-01-07', collected: 70, costs: 28, net: 42 });
    expect(weeks.reduce((sum, { net }) => sum + net, 0)).toBe(93 * 6);
  });

  it('draw costs below 0 under the line of 0', () => {
    const chart = dayChartOf(stepsOf([day(0, { collected: 300, costs: 100 }), day(1, { costs: -100 })]));

    expect([chart.highest, chart.lowest, chart.zeroAt]).toEqual([300, -100, CHART_HEIGHT * 0.75]);
    expect(chart.costs).toBe('0.0,100.0 600.0,200.0');
  });

  it('are not drawn when nothing moved', () => {
    const quiet = stepsOf([day(0), day(1)]);

    expect(hasMovement(quiet)).toBe(false);
    expect(Object.values(dayChartOf(quiet)).join()).not.toContain('NaN');
  });
});

describe('what a member may open from the report', () => {
  it('asks for the right to see buy prices and to set them, before it offers to add them', () => {
    const keys = ['inventory.buy-prices', 'inventory.buy-prices.edit'];

    expect(holding(...keys).addsBuyPrices).toBe(true);
    expect(keys.map((key) => holding(...keys.filter((held) => held !== key)).addsBuyPrices)).toEqual([false, false]);
  });

  it('leads to what lacks a buy price in the days and the store of the report', () => {
    const days = { from: '2026-12-01', to: '2026-12-31' };

    expect(buyPricesPlaceOf(days)).toEqual({ to: '/inventory/buy-prices', search: days });
    expect(buyPricesPlaceOf({ ...days, storeId: '12' }).search).toEqual({ ...days, store: '12' });
  });

  it('says apart how many products and how much packaging lack a buy price', () => {
    const said = (count: number, packagings?: number) =>
      unpricedWordsOf({ key: 'buy-prices', count, ...(packagings !== undefined && { packagings }) });

    expect(said(2)).toEqual([{ id: 'profit.missing-buy-prices', values: { count: 2 } }]);
    expect(said(1, 1)).toEqual([{ id: 'profit.missing-packaging-prices', values: { count: 1 } }]);
    expect(said(3, 1).map(({ values }) => values?.['count'])).toEqual([2, 1]);
  });

  it('leads from a change to its day in the costs, only for who may see them', () => {
    const [costs, ads] = [holding(K.viewExpenses), holding(K.viewAdSpend)];

    expect(placeOfChange(change('salary-changed'), costs)?.search).toEqual({
      ...{ tab: 'costs', from: '2026-12-30', to: '2026-12-30' },
    });
    expect(placeOfChange(change('salary-changed'), ads)).toBeUndefined();
    expect(placeOfChange(change('rate-changed'), ads)?.search).toEqual({ tab: 'rates' });
    expect(placeOfChange(change('end-corrected'), holding(...Object.values(K)))).toBeUndefined();
  });

  it('keeps two changes of one moment apart', () => {
    const rows = listedChangesOf(PROFIT_CHANGE_KINDS.map(change));

    expect(new Set(rows.map(({ id }) => id)).size).toBe(PROFIT_CHANGE_KINDS.length);
  });
});
