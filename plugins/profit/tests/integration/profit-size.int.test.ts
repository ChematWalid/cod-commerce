import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit } from '../../../finance/tests/integration/costs-kit';
import { CHANGE_COUNT_SQL } from '../../infrastructure/profit-changes.sql';
import { REPORT_ROWS_SQL } from '../../infrastructure/report-rows.sql';
import {
  BIG_TABLES,
  BOX,
  CARRIER_FEE,
  COMPENSATION,
  copyOrder,
  copyReturn,
  costsOf,
  costsPerOrder,
  moneyOfOrders,
  PER_ORDER_COSTS,
  REFUND,
  RETURN_FEE,
  type SeededFrom,
  type SeededRange,
  SMALL_TABLES,
} from '../fakes/many-orders';
import { DELIVERY, GOODS, profitKit } from './profit-kit';
import { viewsHttpKit } from './views-http-kit';

const kit = profitKit(1014);
const { a, b, cameBack, changes, inSnapshot, placed, report, sql, store } = kit;

const [ORDERS, ORDERS_OF_B, OLDER_ORDERS, UNIT_COST] = [30_000, 120_000, 300_000, 700];
const SLOWEST_MS = 3_000;
const RANGE = { from: '2026-11-01', to: '2026-11-30' };
const INSTANTS = { from: '2026-11-01T00:00:00+01:00', before: '2026-12-01T00:00:00+01:00' };
const PERIODS = [
  ['one day', { from: '2026-11-12', to: '2026-11-12' }],
  ['one month', RANGE],
  ['366 days', { from: '2025-11-30', to: '2026-11-30' }],
  ['one day of two years ago', { from: '2025-02-12', to: '2025-02-12' }],
] as const;

interface OrdersEnded extends Omit<SeededRange, 'businessId'> {
  readonly at: string;
  readonly placedAt: string;
  readonly days?: number;
}

const IN_RANGE: OrdersEnded = { ...INSTANTS, at: '2026-11-10T10:00:00Z', placedAt: '2026-10-20T10:00:00Z' };
const YEARS_BEFORE: OrdersEnded = {
  ...{ from: '2024-11-01T00:00:00+01:00', before: '2025-11-25T00:00:00+01:00', days: 380 },
  ...{ at: '2024-11-05T10:00:00Z', placedAt: '2024-10-20T10:00:00Z' },
};
const SHARES = { plain: 0.55, exchanged: 0.1, exchanges: 0.1, refunded: 0.1, back: 0.15 } as const;
const CREDIT = GOODS + DELIVERY;

let nextId = 20_000_000;

let productId = '';

async function manyOrdersOf(
  business: BusinessFixture,
  orders: number,
  { at, placedAt, days, ...instants }: OrdersEnded,
): Promise<void> {
  const endedAs = (status: string, column: string): string =>
    `status = '${status}', "confirmedAt" = "createdAt", "dispatchedAt" = "createdAt", "${column}" = '${at}'`;
  const delivered = endedAs('Delivered', 'deliveredAt');
  const many = async (share: number, set: string, links?: SeededFrom['links']): Promise<SeededFrom> => {
    const orderId = await placed(business, { at: placedAt, unitCost: UNIT_COST, set });
    if (business === a())
      await sql('UPDATE cod_order_item SET "productId" = $2 WHERE "codOrderId" = $1', [orderId, productId]);
    const copies = { orderId, firstId: nextId, times: Math.round(orders * share) - 1, days };
    nextId += copies.times + 1;
    await copyOrder(sql, { ...copies, links });
    return copies;
  };
  await many(SHARES.plain, delivered);
  const exchanged = await many(SHARES.exchanged, delivered);
  const paidByCredit = `${delivered}, "exchangeOfOrderId" = ${exchanged.orderId}, "exchangeCredit" = ${String(CREDIT)}`;
  const exchanges = await many(SHARES.exchanges, paidByCredit, { exchangeOfOrderId: exchanged.firstId });
  const refunded = await many(SHARES.refunded, delivered);
  const back = await many(SHARES.back, endedAs('Returned', 'returnedAt'));

  const came = { at, restocked: 2 };
  await cameBack(exchanged.orderId, { ...came, kind: 'exchange', exchangeOrderId: exchanges.orderId });
  await copyReturn(sql, { ...exchanged, links: { exchangeOrderId: exchanges.firstId } });
  await cameBack(refunded.orderId, came);
  await copyReturn(sql, refunded);
  await cameBack(back.orderId, { ...came, kind: 'undelivered' });
  await copyReturn(sql, back);
  await moneyOfOrders(sql, { businessId: business.businessId, ...instants });
}

const measureTables = () => sql(`ANALYZE ${[...BIG_TABLES, ...SMALL_TABLES].join(', ')}`);

beforeAll(async () => {
  productId = await costsKit(kit).productIn(a(), a().stores[0]);
  for (const [business, orders] of [[b(), ORDERS_OF_B] as const, [a(), ORDERS] as const]) {
    await manyOrdersOf(business, orders, IN_RANGE);
    await costsPerOrder(sql, business.businessId, nextId);
    nextId += PER_ORDER_COSTS;
  }
  await measureTables();
  await store().asOwner(a());
}, 300_000);

const timed = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
  const start = performance.now();
  const answer = await work();
  const took = performance.now() - start;
  process.stdout.write(`${what} in ${String(Math.round(took))} ms\n`);
  expect(took).toBeLessThan(SLOWEST_MS);
  return answer;
};

it('reports 30 000 orders with their costs and payouts, among 150 000 of two businesses, within 3 seconds', async () => {
  const numberOf = (part: keyof typeof SHARES): number => Math.round(ORDERS * SHARES[part]);
  const sales = numberOf('plain') + numberOf('exchanged') + numberOf('refunded');
  const reached = sales + numberOf('exchanges');
  const back = numberOf('back');
  const refunds = numberOf('refunded') + numberOf('exchanges');
  const keptGoods = reached - numberOf('exchanged') - numberOf('refunded');

  const pnl = await timed('the profit', () => report(RANGE));
  const { rows } = await timed('the changes', () => changes(RANGE));

  const earned = sales * (GOODS + DELIVERY) - keptGoods * 2 * UNIT_COST - refunds * REFUND;
  const spent = reached * (BOX + CARRIER_FEE) + costsOf(reached);
  expect(pnl.netProfit.amount).toBe(earned - spent + back * (COMPENSATION - RETURN_FEE));
  expect(pnl.deliveryRate).toEqual({ percent: 83, count: sales, of: sales + back });
  expect([rows, pnl.changedSince]).toEqual([[], 0]);
}, 60_000);

it.each([
  ['the amounts', REPORT_ROWS_SQL, []],
  ['the count of changes', CHANGE_COUNT_SQL, [true]],
])('%s are read without going through the rows of every business', async (what, statement, more) => {
  const plan = await inSnapshot<Record<'QUERY PLAN', string>[]>(`EXPLAIN (ANALYZE, COSTS OFF) ${statement}`, [
    ...[a().businessId, INSTANTS.from, INSTANTS.before, null, ...more],
  ]);
  const lines = plan.map((row) => row['QUERY PLAN']);
  process.stdout.write(`the plan of ${what}\n${lines.join('\n')}\n`);

  expect(lines.filter((line) => BIG_TABLES.some((table) => line.includes(`Seq Scan on ${table} `)))).toEqual([]);
});

it('shows the products, wilayas and ads of 30 000 orders, which add up to the report, within 3 seconds each', async () => {
  const views = viewsHttpKit(kit);

  const { rows, tiedToNoProduct } = await timed('the products', () => views.products(RANGE));
  const spread = await timed('the products with shared costs', () => views.products({ ...RANGE, spread: 'true' }));
  const wilayas = await timed('the wilayas', () => views.wilayas(productId, RANGE));
  const ads = await timed('the ads', () => views.ads(productId, RANGE));

  const [{ profit = 0, collected } = { collected: 0 }] = rows;
  const { netProfit, groups } = await report(RANGE);
  expect(profit + (tiedToNoProduct.profit ?? 0)).toBe(netProfit.amount);
  expect(spread.rows.map((row) => row.profit)).toEqual([netProfit.amount]);
  expect(tiedToNoProduct.collected).toBe(ORDERS * SHARES.exchanges * DELIVERY);
  expect(collected + tiedToNoProduct.collected).toBe(groups.find(({ key }) => key === 'collected')?.amount);
  expect(wilayas.rows.map(({ profitBeforeAds }) => profitBeforeAds)).toEqual([profit]);
  expect(ads.rows.map(({ profitAfterAds }) => profitAfterAds)).toEqual([profit]);
}, 90_000);

describe('with 300 000 older orders of the same business', () => {
  const views = viewsHttpKit(kit);
  let monthBefore: unknown;

  beforeAll(async () => {
    await store().asOwner(a());
    monthBefore = await report(RANGE);
    await manyOrdersOf(a(), OLDER_ORDERS, YEARS_BEFORE);
    await measureTables();
    await store().asOwner(a());
  }, 300_000);

  it.each(PERIODS)(
    'answers every view of %s within 3 seconds, and they add up',
    async (period, range) => {
      const pnl = await timed(`the profit of ${period}`, () => report(range));
      const { rows } = await timed(`the changes of ${period}`, () => changes(range));
      const products = await timed(`the products of ${period}`, () => views.products(range));
      const spread = await timed(`the products with shared costs of ${period}`, () =>
        views.products({ ...range, spread: 'true' }),
      );
      const wilayas = await timed(`the wilayas of ${period}`, () => views.wilayas(productId, range));
      const ads = await timed(`the ads of ${period}`, () => views.ads(productId, range));

      const [{ profit = 0 } = {}] = products.rows;
      expect(rows).toEqual([]);
      expect(profit + (products.tiedToNoProduct.profit ?? 0)).toBe(pnl.netProfit.amount);
      expect(spread.rows.map((row) => row.profit)).toEqual([pnl.netProfit.amount]);
      expect(wilayas.rows.map(({ profitBeforeAds }) => profitBeforeAds)).toEqual([profit]);
      expect(ads.rows.map(({ profitAfterAds }) => profitAfterAds)).toEqual([profit]);
    },
    60_000,
  );

  it('reads the same month as without them', async () => {
    expect(await report(RANGE)).toEqual(monthBefore);
  });
});
