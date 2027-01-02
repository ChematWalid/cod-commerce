import { describe, expect, it } from 'vitest';
import { LedgerListService } from '../../application/wallets/ledger-list.service';
import { newestOf, type PagePosition } from '../../domain/page';
import type { LedgerFilter } from '../../domain/ports/ledger-reads.port';
import type { LedgerEntry } from '../../domain/wallets/ledger-types';
import { CALLER, walletWorld } from '../fakes/wallet-world';

const { scope } = CALLER;
const at = (day: number, hour = 12): Date => new Date(Date.UTC(2027, 0, day, hour));

async function ledgerWithSalaries() {
  const world = walletWorld();
  const walletId = world.add({ isDefault: true });
  const post = (type: LedgerEntry['type'], amount: number, occurredAt: Date) =>
    world.ports.ledger.postToOpenWallet(scope, { walletId, type, amount, currency: 'DZD', occurredAt, note: 'Amina' });
  await post('add-cash', 100_000, at(4));
  await post('salary', -30_000, at(5, 9));
  await post('salary', -40_000, at(5, 10));
  await post('salary-correction', 5_000, at(5, 11));
  await post('spend', -700, at(6));
  await post('salary-correction', 30_000, at(7));
  const page = (seesSalaries: boolean, filter: LedgerFilter = {}) =>
    new LedgerListService(world.ports).page(scope, filter, { limit: 10 }, seesSalaries);
  return { page, walletId };
}

describe('the ledger for who may not see single salaries', () => {
  it('holds one row a day for all of them, and nothing of any one', async () => {
    const { page, walletId } = await ledgerWithSalaries();

    const { rows } = await page(false);

    expect(rows.map(({ type, amount }) => [type, amount])).toEqual([
      ['salary', 30_000],
      ['spend', -700],
      ['salary', -65_000],
      ['add-cash', 100_000],
    ]);
    expect(rows[2]).toEqual({
      ...{ id: `${walletId}:2027-01-05`, occurredAt: '2027-01-04T23:00:00.000Z', isDayTotal: true },
      ...{ walletId, type: 'salary', amount: -65_000, currency: 'DZD', groupId: null, storeId: null, codOrderId: null },
      ...{ carrierAccountId: null, itemName: null, quantity: null, actorId: null, note: null },
    });
  });

  it('adds up to the same money, a day of salaries counting as one amount', async () => {
    const { page } = await ledgerWithSalaries();

    expect((await page(true)).totals).toEqual([{ currency: 'DZD', in: '135000', out: '70700', net: '64300' }]);
    expect((await page(false)).totals).toEqual([{ currency: 'DZD', in: '130000', out: '65700', net: '64300' }]);
  });

  it.each<[string, LedgerFilter, number[]]>([
    ['corrections of salaries', { types: ['salary-correction'] }, [30_000, -65_000]],
    ['salaries', { types: ['salary'] }, [30_000, -65_000]],
    ['money in', { direction: 'in' }, [30_000, 100_000]],
    ['money out', { direction: 'out' }, [-700, -65_000]],
    ['other types', { types: ['spend'] }, [-700]],
  ])('takes no day apart when only %s are asked for', async (_case, filter, amounts) => {
    const { page } = await ledgerWithSalaries();

    const { rows, totals } = await page(false, filter);

    expect(rows.map(({ amount }) => amount)).toEqual(amounts);
    expect(totals[0]?.net).toBe(String(amounts.reduce((sum, amount) => sum + amount, 0)));
  });

  it('shows every entry to who may', async () => {
    const { page } = await ledgerWithSalaries();

    expect((await page(true)).rows).toHaveLength(6);
    expect((await page(true)).rows.some(({ isDayTotal }) => isDayTotal)).toBe(false);
  });
});

describe('the newest of two lists', () => {
  const rows: readonly PagePosition[] = [
    { occurredAt: at(5), id: '9' },
    { occurredAt: at(5), id: '10' },
    { occurredAt: at(6), id: '1' },
    { occurredAt: at(4), id: '99' },
  ];

  it.each([1, 2, 3])('walked %i at a time neither repeats nor skips one', (limit) => {
    const walked: string[] = [];
    let after: PagePosition | undefined;
    do {
      const page = newestOf(rows, { after, limit });
      walked.push(...page.map(({ id }) => id));
      after = page.at(-1);
    } while (after !== undefined);

    expect(walked).toEqual(['1', '10', '9', '99']);
  });
});
