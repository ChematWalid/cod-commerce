import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { DueRepository } from '../../infrastructure/dues/due.repository';
import { financeKit } from './finance-kit';

const DUES = 100_000;
const SLOWEST_MS = 5_000;
const kit = financeKit(960);
const { app, scopeOf, sql } = kit;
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

describe('a business with 100 000 refunds of which 50 are owed', () => {
  it('lists the oldest owed ones and adds up all of them', async () => {
    const { businessId, stores } = a;
    const scope = [businessId, stores[0].id, DUES];
    await sql(
      `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "returnId", "dueAt", "createdAt")
         SELECT $1::bigint, $2::bigint, n, 'buyer-refund', n, n, timestamptz '2026-01-01' + n * interval '1 minute', now()
         FROM generate_series(1, $3::int) n`,
      scope,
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

    expect(refunds.map(({ id }) => id)).toEqual(
      Array.from({ length: 20 }, (_none, index) => String((index + 1) * 2_000)),
    );
    expect(entries).toHaveLength(20);
    expect(left).toBe(25_000n);
  });
});
