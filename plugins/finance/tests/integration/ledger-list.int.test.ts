import type { LedgerRowView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { LedgerListService } from '../../application/wallets/ledger-list.service';
import type { LedgerFilter, LedgerPosition } from '../../domain/ports/ledger-reads.port';
import { A, B, financeKit } from './finance-kit';

const kit = financeKit(942);
const { app, scopeOf, makeWallet, post } = kit;
const NOON = new Date('2026-12-10T12:00:00.000Z');
const LATER = new Date('2026-12-11T12:00:00.000Z');

let [cash, usd, ofB] = ['', '', ''];

const page = async (filter: LedgerFilter = {}, after?: LedgerPosition, limit = 100, business = A) =>
  app()
    .get(LedgerListService)
    .page(await scopeOf(business), filter, { after, limit });

async function everyRow(limit: number): Promise<LedgerRowView[]> {
  const rows: LedgerRowView[] = [];
  let after: LedgerPosition | undefined;
  do {
    const { rows: found, next } = await page({}, after, limit);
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
