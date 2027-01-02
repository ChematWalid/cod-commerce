import type { BusinessFixture } from '@cod/testing';
import { beforeAll, expect, it } from 'vitest';
import { costsKit } from '../../../finance/tests/integration/costs-kit';
import { CHANGE_COUNT_SQL } from '../../infrastructure/profit-changes.sql';
import { REPORT_ROWS_SQL } from '../../infrastructure/report-rows.sql';
import { DELIVERY, GOODS, profitKit } from './profit-kit';
import { viewsHttpKit } from './views-http-kit';

const kit = profitKit(1014);
const { a, b, cameBack, changes, placed, report, sql, store } = kit;

const [ORDERS, ORDERS_OF_B, UNIT_COST] = [30_000, 120_000, 700];
const SLOWEST_MS = 3_000;
const RANGE = { from: '2026-11-01', to: '2026-11-30' };
const [AT, PLACED_AT] = ['2026-11-10T10:00:00Z', '2026-10-20T10:00:00Z'];
const PARTS = ['delivered', 'deliveredToo', 'deliveredLast', 'back'] as const;

let nextId = 20_000_000;

const COPIES = [
  { table: 'cod_order', ownIds: ['id', 'orderId'], from: 'id' },
  { table: 'cod_order_item', ownIds: ['id', 'codOrderId'], from: 'codOrderId' },
  { table: 'goods_out', ownIds: ['id', 'codOrderId'], from: 'codOrderId' },
  { table: 'return_record', ownIds: ['id', 'codOrderId'], from: 'codOrderId' },
  { table: 'return_record_item', ownIds: ['id', 'returnId', 'itemId'], from: 'returnId' },
  { table: 'goods_back', ownIds: ['id', 'codOrderId', 'returnId'], from: 'codOrderId' },
] as const;

const BIG_TABLES = COPIES.map(({ table }) => table);

async function copied({ table, ownIds, from }: (typeof COPIES)[number], orderId: string, times: number) {
  const ids = ownIds.map((column) => `'${column}', $2::bigint + n`).join(', ');
  const days = `'deliveredAt', row."deliveredAt" + (n % 15) * interval '1 day'`;
  await sql(
    `INSERT INTO ${table} SELECT (jsonb_populate_record(NULL::${table},
         to_jsonb(row) || jsonb_build_object(${ids}${table === 'cod_order' ? `, ${days}` : ''}))).*
       FROM ${table} row, generate_series(1, $3::int) n WHERE row."${from}" = $1`,
    [orderId, nextId, times],
  );
}

async function manyOrdersOf(business: BusinessFixture, orders: number): Promise<void> {
  const each = orders / PARTS.length;
  for (const part of PARTS) {
    const column = part === 'back' ? 'returnedAt' : 'deliveredAt';
    const status = part === 'back' ? 'Returned' : 'Delivered';
    const set = `status = '${status}', "confirmedAt" = "createdAt", "dispatchedAt" = "createdAt", "${column}" = '${AT}'`;
    const orderId = await placed(business, { at: PLACED_AT, unitCost: UNIT_COST, set });
    if (part === 'back') await cameBack(orderId, { kind: 'undelivered', at: AT, restocked: 2 });
    for (const copy of COPIES) await copied(copy, orderId, each - 1);
    nextId += each;
  }
}

beforeAll(async () => {
  await manyOrdersOf(b(), ORDERS_OF_B);
  await manyOrdersOf(a(), ORDERS);
  await sql(`ANALYZE ${BIG_TABLES.join(', ')}`);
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

it('reports 30 000 orders of one business among 150 000 within 3 seconds', async () => {
  const delivered = (ORDERS * 3) / 4;

  const pnl = await timed('the profit', () => report(RANGE));
  const { rows } = await timed('the changes', () => changes(RANGE));

  expect(pnl.netProfit.amount).toBe(delivered * (GOODS + DELIVERY - 2 * UNIT_COST));
  expect(pnl.deliveryRate).toEqual({ percent: 75, count: delivered, of: ORDERS });
  expect([rows, pnl.changedSince]).toEqual([[], 0]);
}, 60_000);

it.each([
  ['the amounts', REPORT_ROWS_SQL],
  ['the count of changes', CHANGE_COUNT_SQL],
])('%s are read without going through the orders of every business', async (_what, statement) => {
  const plan = await sql<Record<'QUERY PLAN', string>>(`EXPLAIN ${statement}`, [
    a().businessId,
    `${RANGE.from}T00:00:00+01:00`,
    '2026-12-01T00:00:00+01:00',
    null,
  ]);
  const lines = plan.map((row) => row['QUERY PLAN']);

  expect(lines.filter((line) => BIG_TABLES.some((table) => line.includes(`Seq Scan on ${table} `)))).toEqual([]);
});

it('shows the products, wilayas and ads of 30 000 orders, which add up to the report, within 6 seconds each', async () => {
  const slowestMs = 6_000;
  const views = viewsHttpKit(kit);
  const productId = await costsKit(kit).productIn(a(), a().stores[0]);
  await sql('UPDATE cod_order_item SET "productId" = $2 WHERE "businessId" = $1', [a().businessId, productId]);
  const inTime = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
    const start = performance.now();
    const answer = await work();
    const took = Math.round(performance.now() - start);
    process.stdout.write(`the ${what} of ${String(ORDERS)} orders in ${String(took)} ms\n`);
    expect(took).toBeLessThan(slowestMs);
    return answer;
  };

  const { rows, tiedToNoProduct = 0 } = await inTime('products', () => views.products(RANGE));
  const wilayas = await inTime('wilayas', () => views.wilayas(productId, RANGE));
  const ads = await inTime('ads', () => views.ads(productId, RANGE));

  const [profit = 0] = rows.map((row) => row.profit);
  expect(profit + tiedToNoProduct).toBe((await report(RANGE)).netProfit.amount);
  expect(wilayas.rows.map(({ profitBeforeAds }) => profitBeforeAds)).toEqual([profit]);
  expect(ads.rows.map(({ profitAfterAds }) => profitAfterAds)).toEqual([profit]);
}, 90_000);
