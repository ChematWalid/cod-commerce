import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FINANCE_METRICS } from '../../domain/constants';
import type { LedgerEntry } from '../../domain/wallets/ledger-types';
import { WalletTransactionEntity } from '../../infrastructure/wallets/wallet-transaction.entity';
import { A, B, financeKit } from './finance-kit';

const counted: unknown[] = [];
const logged: string[] = [];

beforeAll(() => {
  const meterOf = metrics.getMeter.bind(metrics);
  vi.spyOn(metrics, 'getMeter').mockImplementation((...named) => {
    const meter = meterOf(...named);
    const createCounter: Meter['createCounter'] = (name, options) =>
      name === FINANCE_METRICS.ledgerEntries
        ? { add: (value, labels) => value > 0 && counted.push(labels) }
        : meter.createCounter(name, options);
    return Object.assign(Object.create(meter) as Meter, { createCounter });
  });
});

const kit = financeKit(940);
const { newId, ledger, rowsOf, sql, scopeOf, inTransaction, makeWallet, post } = kit;
const entriesOf = async (business: string, walletId: string) =>
  rowsOf(WalletTransactionEntity).find(await scopeOf(business), { where: { walletId } });

beforeAll(() => {
  vi.spyOn(Logger, 'info').mockImplementation((line) => {
    logged.push(line);
  });
});
afterAll(() => {
  vi.restoreAllMocks();
});

describe('the ledger', () => {
  it('a balance is the sum of its entries', async () => {
    const [wallet, other] = [await makeWallet(A), await makeWallet(A)];
    for (const amount of [10_000, -2_500, -8_000]) await post(A, wallet, { amount });
    await post(A, other, { amount: 40 });

    const balances = await ledger().balances(await scopeOf(A));

    expect([balances.get(wallet)?.balance, balances.get(other)?.balance]).toEqual([-500n, 40n]);
  });

  it('adds up past what a number counts exactly', async () => {
    const wallet = await makeWallet(A);
    for (let entry = 0; entry < 2; entry += 1) await post(A, wallet, { amount: Number.MAX_SAFE_INTEGER });

    const balances = await ledger().balances(await scopeOf(A));

    expect(balances.get(wallet)?.balance).toBe(2n * BigInt(Number.MAX_SAFE_INTEGER));
  });

  it('keeps what an entry is about', async () => {
    const wallet = await makeWallet(A);
    const occurredAt = new Date('2026-12-01T09:00:00Z');
    const item = { itemType: 'variant', itemId: '42', itemName: 'Kaftan', quantity: 10 } as const;
    const facts = { storeId: '5', groupId: '6', codOrderId: '8', parcelId: '9', carrierAccountId: '10' };

    const id = await post(A, wallet, { amount: -9_000, occurredAt, item, ...facts, actorId: 1, note: 'first lot' });

    expect(await entriesOf(A, wallet)).toEqual([
      expect.objectContaining({ id, amount: '-9000', currency: 'DZD', occurredAt, ...item, ...facts, actorId: 1 }),
    ]);
  });

  it.each(['UPDATE', 'DELETE'] as const)('the database refuses to change an entry: %s', async (verb) => {
    const wallet = await makeWallet(A);
    const id = await post(A, wallet);
    const [partition] = await sql<{ name: string }>(
      'SELECT tableoid::regclass::text AS name FROM wallet_transaction WHERE id = $1',
      [id],
    );
    const before = await entriesOf(A, wallet);

    for (const table of ['wallet_transaction', partition?.name ?? '']) {
      const change = verb === 'UPDATE' ? `UPDATE ${table} SET amount = 1` : `DELETE FROM ${table}`;
      await expect(sql(`${change} WHERE id = $1`, [id])).rejects.toThrow('wallet_transaction is append-only');
    }

    expect(partition?.name).toMatch(/^wallet_transaction_p\d{6}$/);
    expect(await entriesOf(A, wallet)).toEqual(before);
  });

  it('writes, counts and logs nothing when the caller rolls back, and tells of a commit exactly once', async () => {
    const wallet = await makeWallet(A);
    const entryOf = (type: LedgerEntry['type']): LedgerEntry => {
      return { walletId: wallet, type, amount: 10, currency: 'DZD', occurredAt: new Date() };
    };

    const rolledBack = inTransaction(A, async (tx) => {
      await ledger().postToOpenWallet(tx, entryOf('capital-reduce'));
      throw new Error('the caller failed');
    });
    await expect(rolledBack).rejects.toThrow('the caller failed');
    expect(await entriesOf(A, wallet)).toEqual([]);
    const entryId = await inTransaction(A, (tx) => ledger().postToOpenWallet(tx, entryOf('capital-add')));

    const toldOfWallet = () => logged.filter((line) => line.includes(`"walletId":"${wallet}"`));
    await vi.waitFor(() => {
      expect(toldOfWallet()).not.toEqual([]);
    });
    expect(toldOfWallet().map((line) => JSON.parse(line) as unknown)).toEqual([
      expect.objectContaining({ event: 'finance.ledger_entry', entryId, type: 'capital-add' }),
    ]);
    const isOfCapital = (labels: unknown) => JSON.stringify(labels).includes('capital-');
    expect(counted.filter(isOfCapital)).toEqual([{ type: 'capital-add' }]);
  });

  it("the database refuses an entry of an unknown wallet, another business's, or in another currency", async () => {
    const [ofA, ofB] = [await makeWallet(A), await makeWallet(B)];
    const insert = (walletId: string, currency: string) =>
      sql(
        `INSERT INTO wallet_transaction ("businessId", "recordedAt", id, "occurredAt", "walletId", type, amount, currency)
         VALUES ($1, now(), $2, now(), $3, 'add-cash', 10, $4)`,
        [A, newId(), walletId, currency],
      );

    for (const [walletId, currency] of [
      [newId(), 'DZD'],
      [ofB, 'DZD'],
      [ofA, 'USD'],
    ] as const) {
      await expect(insert(walletId, currency)).rejects.toMatchObject({
        driverError: { code: '23503', constraint: 'FK_wallet_transaction_wallet' },
      });
    }
    await expect(insert(ofA, 'DZD')).resolves.toBeDefined();
  });

  it.each([
    ['0', { amount: 0 }, C.INVALID_AMOUNT],
    ['another currency', { currency: 'EUR' }, C.CURRENCY_MISMATCH],
  ] as const)('refuses %s and writes nothing', async (_case, change, code) => {
    const wallet = await makeWallet(A);

    await expect(post(A, wallet, change)).rejects.toMatchObject({ code });
    expect(await entriesOf(A, wallet)).toEqual([]);
  });
});

describe('two businesses', () => {
  it("A never reads or posts to B's wallet", async () => {
    const wallet = await makeWallet(B);
    await post(B, wallet, { amount: 700 });

    await expect(post(A, wallet)).rejects.toMatchObject({ code: C.WALLET_NOT_FOUND });

    expect((await ledger().balances(await scopeOf(A))).has(wallet)).toBe(false);
    expect(await entriesOf(A, wallet)).toEqual([]);
    expect((await ledger().balances(await scopeOf(B))).get(wallet)?.balance).toBe(700n);
  });
});
