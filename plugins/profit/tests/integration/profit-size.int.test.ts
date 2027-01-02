import type { BusinessFixture } from '@cod/testing';
import { beforeAll, expect, it } from 'vitest';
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
  moneyOfOrders,
  REFUND,
  RETURN_FEE,
  type SeededFrom,
  SMALL_TABLES,
} from '../fakes/many-orders';
import { DELIVERY, GOODS, profitKit } from './profit-kit';
import { viewsHttpKit } from './views-http-kit';

const kit = profitKit(1014);
const { a, b, cameBack, changes, inSnapshot, placed, report, sql, store } = kit;

const [ORDERS, ORDERS_OF_B, UNIT_COST] = [30_000, 120_000, 700];
const SLOWEST_MS = 3_000;
const RANGE = { from: '2026-11-01', to: '2026-11-30' };
const INSTANTS = { from: '2026-11-01T00:00:00+01:00', before: '2026-12-01T00:00:00+01:00' };
const [AT, PLACED_AT] = ['2026-11-10T10:00:00Z', '2026-10-20T10:00:00Z'];
const SHARES = { plain: 0.55, exchanged: 0.1, exchanges: 0.1, refunded: 0.1, back: 0.15 } as const;
const CREDIT = GOODS + DELIVERY;

let nextId = 20_000_000;

const endedAs = (status: string, column: string): string =>
  `status = '${status}', "confirmedAt" = "createdAt", "dispatchedAt" = "createdAt", "${column}" = '${AT}'`;
const DELIVERED = endedAs('Delivered', 'deliveredAt');

async function manyOrdersOf(business: BusinessFixture, orders: number): Promise<void> {
  const many = async (share: number, set: string, links?: SeededFrom['links']): Promise<SeededFrom> => {
    const orderId = await placed(business, { at: PLACED_AT, unitCost: UNIT_COST, set });
    const copies = { orderId, firstId: nextId, times: Math.round(orders * share) - 1 };
    nextId += copies.times + 1;
    await copyOrder(sql, { ...copies, links });
    return copies;
  };
  await many(SHARES.plain, DELIVERED);
  const exchanged = await many(SHARES.exchanged, DELIVERED);
  const paidByCredit = `${DELIVERED}, "exchangeOfOrderId" = ${exchanged.orderId}, "exchangeCredit" = ${String(CREDIT)}`;
  const exchanges = await many(SHARES.exchanges, paidByCredit, { exchangeOfOrderId: exchanged.firstId });
  const refunded = await many(SHARES.refunded, DELIVERED);
  const back = await many(SHARES.back, endedAs('Returned', 'returnedAt'));

  const came = { at: AT, restocked: 2 };
  await cameBack(exchanged.orderId, { ...came, kind: 'exchange', exchangeOrderId: exchanges.orderId });
  await copyReturn(sql, { ...exchanged, links: { exchangeOrderId: exchanges.firstId } });
  await cameBack(refunded.orderId, came);
  await copyReturn(sql, refunded);
  await cameBack(back.orderId, { ...came, kind: 'undelivered' });
  await copyReturn(sql, back);
  await moneyOfOrders(sql, { businessId: business.businessId, ...INSTANTS }, nextId);
}

beforeAll(async () => {
  await manyOrdersOf(b(), ORDERS_OF_B);
  await manyOrdersOf(a(), ORDERS);
  await sql(`ANALYZE ${[...BIG_TABLES, ...SMALL_TABLES].join(', ')}`);
  await store().asOwner(a());
}, 300_000);

const timed = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
  const start = performance.now();
  const answer = await work();
  const took = performance.now() - start;
  process.stdout.write(`${what} of ${String(ORDERS)} orders in ${String(Math.round(took))} ms\n`);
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
  ['the amounts', REPORT_ROWS_SQL],
  ['the count of changes', CHANGE_COUNT_SQL],
])('%s are read without going through the rows of every business', async (what, statement) => {
  const plan = await inSnapshot<Record<'QUERY PLAN', string>[]>(`EXPLAIN (ANALYZE, COSTS OFF) ${statement}`, [
    ...[a().businessId, INSTANTS.from, INSTANTS.before, null],
  ]);
  const lines = plan.map((row) => row['QUERY PLAN']);
  process.stdout.write(`the plan of ${what}\n${lines.join('\n')}\n`);

  expect(lines.filter((line) => BIG_TABLES.some((table) => line.includes(`Seq Scan on ${table} `)))).toEqual([]);
});

it('shows the products, wilayas and ads of 30 000 orders, which add up to the report, within 3 seconds each', async () => {
  const views = viewsHttpKit(kit);
  const productId = await costsKit(kit).productIn(a(), a().stores[0]);
  await sql('UPDATE cod_order_item SET "productId" = $2 WHERE "businessId" = $1', [a().businessId, productId]);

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
