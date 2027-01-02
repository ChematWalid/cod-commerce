import type { Pnl, ProfitGroup } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type PnlFacts, pnlOf } from '../../domain/pnl';
import type { ReportRow } from '../../domain/report-facts';

const DAY = '2026-12-10';
const NO_ORDERS = { delivered: 0, cameBack: 0, confirmed: 0, placed: 0 };

const row = (line: ReportRow['line'], amount: number, more: Partial<ReportRow> = {}): ReportRow => ({
  ...{ line, amount, day: DAY, category: null, isShared: false, unpricedProductIds: [], unpricedPackagingIds: [] },
  ...more,
});
const report = (rows: readonly ReportRow[], more: Partial<PnlFacts> = {}): Pnl =>
  pnlOf({
    ...{ days: { from: DAY, to: DAY }, isOneStore: false, orders: NO_ORDERS, seesExpenses: true },
    ...{ missing: [], changedSince: null },
    ...more,
    rows,
  });
const groupIn = ({ groups }: Pnl, key: ProfitGroup) => groups.find((group) => group.key === key);
const figuresIn = ({ groups }: Pnl) => groups.map(({ key, amount, percent }) => [key, amount, percent]);

describe('the worked example: one order delivered, one back, one on its way, one pending', () => {
  const pnl = report(
    [
      row('goods', 8_820),
      row('goods-cost', -4_000),
      row('delivery-charged', 800),
      row('return-fees', -200, { day: '2026-12-11' }),
    ],
    {
      days: { from: DAY, to: '2026-12-12' },
      orders: { delivered: 1, cameBack: 1, confirmed: 3, placed: 4 },
      missing: [{ key: 'buy-prices', count: 1 }],
    },
  );

  it('has each group with its share of the goods collected', () => {
    expect(figuresIn(pnl)).toEqual([
      ['collected', 8_820, 100],
      ['goods', -4_000, -45],
      ['delivery', 800, 9],
      ['returns', -200, -2],
      ['ads', 0, 0],
      ['expenses', 0, 0],
    ]);
  });

  it('earns 5 420, before and after ads and expenses', () => {
    expect([pnl.grossProfit, pnl.netProfit]).toEqual([
      { amount: 5_420, percent: 61 },
      { amount: 5_420, percent: 61 },
    ]);
    expect(pnl).toMatchObject({ perDelivered: { state: 'known', amount: 5_420 }, adCostPerDelivered: 0 });
  });

  it('delivers half of what ended, confirms three of four, and says that one thing is missing', () => {
    expect(pnl.deliveryRate).toEqual({ percent: 50, of: 2, count: 1 });
    expect(pnl.confirmationRate).toEqual({ percent: 75, of: 4, count: 3 });
    expect(pnl.missingCount).toBe(1);
  });

  it('has every day of the range, and they add up to the lines', () => {
    expect(pnl.series).toEqual([
      { day: DAY, collected: 8_820, costs: 3_200, net: 5_620 },
      { day: '2026-12-11', collected: 0, costs: 200, net: -200 },
      { day: '2026-12-12', collected: 0, costs: 0, net: 0 },
    ]);
  });
});

describe('a profit report', () => {
  it('takes ads and expenses off the gross profit, and shares the ads over the delivered orders', () => {
    const pnl = report([row('goods', 1_000), row('ad-spend', -301), row('expenses', -100)], {
      orders: { ...NO_ORDERS, delivered: 2 },
    });

    expect([pnl.grossProfit.amount, pnl.netProfit.amount, pnl.adCostPerDelivered]).toEqual([1_000, 599, 151]);
    expect(pnl.perDelivered).toEqual({ state: 'known', amount: 300 });
  });

  it('with nothing sold and a rent is a loss without a percentage or a rate', () => {
    const pnl = report([row('expenses', -20_000, { category: 'rent' })]);

    expect(pnl.netProfit).toEqual({ amount: -20_000, percent: null });
    expect(groupIn(pnl, 'expenses')).toMatchObject({ amount: -20_000, percent: null });
    expect([pnl.deliveryRate, pnl.confirmationRate, pnl.adCostPerDelivered]).toEqual([null, null, null]);
    expect(pnl.perDelivered).toEqual({ state: 'none' });
  });

  it('has no profit per delivered order while the price of any unit is missing', () => {
    const orders = { ...NO_ORDERS, delivered: 3 };

    const pnl = report([row('goods', 900), row('goods-lost', 0, { unpricedProductIds: ['3'] })], { orders });

    expect(pnl.perDelivered).toEqual({ state: 'incomplete' });
  });

  it('shows the carriers once one of their lines has an amount, also when they add up to 0', () => {
    const quiet = report([row('goods', 10), row('unpaid-cash', 0)]);
    const settled = report([row('unpaid-cash', -500), row('compensation', 500)]);

    expect(groupIn(quiet, 'carriers')).toBeUndefined();
    expect(groupIn(settled, 'carriers')).toMatchObject({
      amount: 0,
      parts: [
        { line: 'unpaid-cash', amount: -500 },
        { line: 'compensation', amount: 500 },
      ],
    });
  });

  it('names what costs and ads were for only to who may see it', () => {
    const rows = [
      row('expenses', -50, { category: 'rent' }),
      row('expenses', -20, { category: 'packaging' }),
      row('expenses', -5, { category: 'rent', day: '2026-12-11' }),
      row('ad-spend', -7, { category: 'facebook' }),
    ];

    const [seen, hidden] = [report(rows), report(rows, { seesExpenses: false })];

    expect(groupIn(seen, 'expenses')?.parts).toEqual([
      {
        line: 'expenses',
        amount: -75,
        categories: [
          { key: 'packaging', amount: -20 },
          { key: 'rent', amount: -55 },
        ],
      },
    ]);
    expect(groupIn(seen, 'goods')?.parts[0]).toEqual({ line: 'goods-cost', amount: 0 });
    expect(groupIn(hidden, 'expenses')?.parts).toEqual([{ line: 'expenses', amount: -75 }]);
    expect(JSON.stringify(hidden)).not.toContain('categories');
    expect(hidden.netProfit).toEqual(seen.netProfit);
  });

  it('has one day for the last day a date can name', () => {
    const days = { from: '9999-12-31', to: '9999-12-31' };

    expect(report([], { days }).series.map(({ day }) => day)).toEqual(['9999-12-31']);
  });

  it('of one store tells apart what belongs to no store, and counts none of it', () => {
    const shared = row('expenses', -20_000, { isShared: true, unpricedProductIds: ['3'] });

    const pnl = report([row('goods', 3_000), shared], { isOneStore: true, orders: { ...NO_ORDERS, delivered: 1 } });

    expect(pnl.netProfit.amount).toBe(3_000);
    expect(pnl.sharedElsewhere).toBe(-20_000);
    expect(pnl.series[0]?.net).toBe(3_000);
    expect(pnl.perDelivered).toEqual({ state: 'known', amount: 3_000 });
    expect(report([row('goods', 3_000)]).sharedElsewhere).toBeNull();
    expect(report([row('goods', 3_000)], { isOneStore: true }).sharedElsewhere).toBe(0);
  });
});
