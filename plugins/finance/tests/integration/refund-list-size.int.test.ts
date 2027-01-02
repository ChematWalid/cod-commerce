import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { DueRepository } from '../../infrastructure/dues/due.repository';
import { financeKit } from './finance-kit';
import { heldOrdersKit } from './held-orders-kit';

const DUES = 100_000;
const SLOWEST_MS = 5_000;
const kit = financeKit(960);
const { app, scopeOf, sql } = kit;
const { placed } = heldOrdersKit(kit, 960_000);
let a: BusinessFixture;

beforeAll(async () => {
  ({ a } = await kit.actingAsOwners());
});

const timed = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
  const start = performance.now();
  const answer = await work();
  const took = performance.now() - start;
  process.stdout.write(`${what} of 50 owed among ${String(DUES)} refunds in ${String(Math.round(took))} ms\n`);
  expect(took).toBeLessThan(SLOWEST_MS);
  return answer;
};

describe('a business with 100 000 refunds, four for each order, of which 50 are owed', () => {
  it('lists the oldest owed ones, adds up all of them and finds those of an order with its exchange', async () => {
    const { businessId, stores } = a;
    const [first, exchange] = [await placed(a, { total: 500 }), await placed(a, { total: 500 })];
    await sql('UPDATE cod_order SET "exchangeOfOrderId" = $2 WHERE id = $1', [exchange, first]);
    const scope = [businessId, stores[0].id, DUES];
    await sql(
      `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "returnId", "dueAt", "createdAt")
         SELECT $1::bigint, $2::bigint, n, 'buyer-refund',
           CASE n - n % 4 WHEN 2000 THEN $4::bigint WHEN 4000 THEN $5::bigint ELSE n - n % 4 END, n, timestamptz '2026-01-01' + n * interval '1 minute', now()
         FROM generate_series(1, $3::int) n`,
      [...scope, first, exchange],
    );
    await sql(
      `INSERT INTO finance_due_entry
           ("businessId", "storeId", id, "dueId", sequence, kind, amount, "walletId", method, "occurredAt", "createdAt")
         SELECT $1::bigint, $2::bigint, n * 2 + part, n, part, CASE part WHEN 1 THEN 'proposal' ELSE 'payment' END, 500,
           CASE part WHEN 2 THEN 1 END, CASE part WHEN 2 THEN 'cash' END, now(), now()
         FROM generate_series(1, $3::int) n, generate_series(1, 2) part WHERE part = 1 OR n % 2000 <> 0`,
      scope,
    );
    await sql('ANALYZE finance_due, finance_due_entry');
    const [dues, tenant] = [app().get(DueRepository), await scopeOf(businessId)];

    const { refunds, entries } = await timed('the first page', () => dues.oldestFirst(tenant, 'owed', { limit: 20 }));
    const left = await timed('the total', () => dues.leftIn(tenant, 'owed'));
    const family = await timed('one order with its exchange', () => dues.refundsOfOrders(tenant, [first, exchange]));

    expect(refunds.map(({ id }) => id)).toEqual(
      Array.from({ length: 20 }, (_none, index) => String((index + 1) * 2_000)),
    );
    expect(entries).toHaveLength(20);
    expect(left).toBe(25_000n);
    expect(family.refunds.map(({ id }) => Number(id)).sort((one, other) => one - other)).toEqual([
      ...[2_000, 2_001, 2_002, 2_003, 4_000, 4_001, 4_002, 4_003],
    ]);
    expect(family.entries).toHaveLength(14);
  });

  it.each([
    [
      'the refunds of one order family',
      'finance_due_of_order',
      `SELECT * FROM finance_due WHERE "businessId" = $1 AND kind = 'buyer-refund' AND "codOrderId" = ANY('{5,6}'::bigint[])`,
    ],
    [
      'the entries of one day',
      'finance_due_entry_day',
      `SELECT * FROM finance_due_entry WHERE "businessId" = $1 AND "occurredAt" >= '2020-01-01' AND "occurredAt" < '2020-01-02'`,
    ],
  ])('reads %s by the index %s', async (_what, index, statement) => {
    const plan = await sql<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`, [a.businessId]);

    expect(plan.map((line) => line['QUERY PLAN']).join('\n')).toContain(index);
  });
});
