import type { LedgerRowView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { LedgerListService } from '../../application/wallets/ledger-list.service';
import type { PagePosition } from '../../domain/page';
import type { LedgerFilter } from '../../domain/ports/ledger-reads.port';
import { WalletTransactionEntity } from '../../infrastructure/wallets/wallet-transaction.entity';
import { A, B, financeKit } from './finance-kit';

const kit = financeKit(942);
const { app, scopeOf, makeWallet, post, newId, rowsOf, sql } = kit;
const NOON = new Date('2026-12-10T12:00:00.000Z');
const LATER = new Date('2026-12-11T12:00:00.000Z');

let [cash, usd, ofB] = ['', '', ''];

const page = async (filter: LedgerFilter = {}, after?: PagePosition, limit = 100, business = A) =>
  app()
    .get(LedgerListService)
    .page(await scopeOf(business), filter, { after, limit }, true);

async function everyRow(limit: number, business = A): Promise<LedgerRowView[]> {
  const rows: LedgerRowView[] = [];
  let after: PagePosition | undefined;
  do {
    const { rows: found, next } = await page({}, after, limit, business);
    rows.push(...found);
    after = next ?? undefined;
  } while (after !== undefined);
  return rows;
}

beforeAll(async () => {
  [cash, usd, ofB] = [await makeWallet(A), await makeWallet(A, { currency: 'USD' }), await makeWallet(B)];
  for (const amount of [1_000, 2_000, 3_000, -400, -500]) {
    await post(A, cash, { amount, type: amount > 0 ? 'add-cash' : 'spend', occurredAt: NOON });
  }
  await post(A, usd, { amount: 70, currency: 'USD', type: 'capital-add', occurredAt: LATER });
  await post(B, ofB, { amount: 9, occurredAt: NOON });
});

describe('the pages of the ledger', () => {
  it.each([1, 2, 5])('of %i rows neither repeat nor skip entries of the same moment', async (limit) => {
    const [whole, walked] = [(await page()).rows, await everyRow(limit)];

    expect(whole).toHaveLength(6);
    expect(walked).toEqual(whole);
    expect(whole[0]).toMatchObject({ walletId: usd, occurredAt: LATER.toISOString() });
  });

  it("never lead into another business, not even from another business's position", async () => {
    const { rows } = await page({}, { occurredAt: LATER, id: '9223372036854775807' }, 100, B);

    expect(rows.map(({ walletId }) => walletId)).toEqual([ofB]);
  });
});

describe('a ledger that lies in two monthly partitions', () => {
  const business = '7003';
  const at = (hour: number): Date => new Date(Date.UTC(2026, 11, 10, hour));
  const postNextMonth = async (walletId: string, amount: number, occurredAt: Date): Promise<void> => {
    const now = new Date();
    const recordedAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 2));
    const entry = { id: newId(), walletId, type: 'spend', amount: String(amount), currency: 'DZD' } as const;
    await rowsOf(WalletTransactionEntity).insert(await scopeOf(business), { ...entry, occurredAt, recordedAt });
  };

  it('pages newest first and adds up across both', async () => {
    const walletId = await makeWallet(business);
    await post(business, walletId, { amount: 1_000, occurredAt: at(9) });
    await postNextMonth(walletId, -200, at(10));
    await post(business, walletId, { amount: 30, occurredAt: at(11) });
    await postNextMonth(walletId, -4, at(12));

    const partitions = await sql('SELECT DISTINCT tableoid FROM wallet_transaction WHERE "walletId" = $1', [walletId]);
    const walked = await everyRow(1, business);
    const { totals } = await page({}, undefined, 1, business);

    expect(partitions).toHaveLength(2);
    expect(walked.map(({ amount }) => amount)).toEqual([-4, 30, -200, 1_000]);
    expect(totals).toEqual([{ currency: 'DZD', in: '1030', out: '204', net: '826' }]);
  });
});

describe('the filters of the ledger', () => {
  const dzd = (plus: string, minus: string, net: string) => ({ currency: 'DZD', in: plus, out: minus, net });
  const dollars = { currency: 'USD', in: '70', out: '0', net: '70' };

  it.each<[string, () => LedgerFilter, number, object[]]>([
    ['nothing', () => ({}), 6, [dzd('6000', '900', '5100'), dollars]],
    ['a wallet', () => ({ walletIds: [cash] }), 5, [dzd('6000', '900', '5100')]],
    ['types', () => ({ types: ['spend', 'capital-add'] }), 3, [dzd('0', '900', '-900'), dollars]],
    ['money in', () => ({ direction: 'in' }), 4, [dzd('6000', '0', '6000'), dollars]],
    ['money out', () => ({ direction: 'out' }), 2, [dzd('0', '900', '-900')]],
    ['days from', () => ({ from: LATER }), 1, [dollars]],
    ['days before', () => ({ before: LATER }), 5, [dzd('6000', '900', '5100')]],
    ['no wallet at all', () => ({ walletIds: [] }), 0, []],
  ])('by %s narrow the rows and the totals of each currency', async (_case, filterOf, count, expected) => {
    const { rows, totals } = await page(filterOf());

    expect(rows).toHaveLength(count);
    expect(totals).toHaveLength(expected.length);
    expect(totals).toEqual(expect.arrayContaining(expected));
  });
});

describe('the salaries of the ledger by day', () => {
  const business = '7004';

  it("are added up per day of the business's time zone, each day a row of its own", async () => {
    const walletId = await makeWallet(business);
    const salary = (amount: number, occurredAt: string) =>
      post(business, walletId, { type: 'salary', amount, occurredAt: new Date(occurredAt) });
    await salary(-100, '2026-12-10T22:30:00.000Z');
    await salary(-20, '2026-12-10T23:30:00.000Z');
    await salary(-3, '2026-12-11T12:00:00.000Z');
    await post(business, walletId, { amount: 5, occurredAt: NOON });
    await post(A, cash, { type: 'salary', amount: -7_777, occurredAt: NOON });

    const { rows, totals } = await app()
      .get(LedgerListService)
      .page(await scopeOf(business), {}, { limit: 100 }, false);

    expect(rows.map(({ id, amount }) => [id, amount])).toEqual([
      [`${walletId}:2026-12-11`, -23],
      [expect.any(String), 5],
      [`${walletId}:2026-12-10`, -100],
    ]);
    expect(totals).toEqual([{ currency: 'DZD', in: '5', out: '123', net: '-118' }]);
  });
});
