import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { WalletTransactionEntity } from '../../infrastructure/wallets/wallet-transaction.entity';
import { A, B, financeKit } from './finance-kit';

const kit = financeKit(940);
const { ledger, rowsOf, sql, scopeOf, inTransaction, makeWallet, post } = kit;
const entriesOf = async (business: string, walletId: string) =>
  rowsOf(WalletTransactionEntity).find(await scopeOf(business), { where: { walletId } });

describe('the ledger', () => {
  it('a balance is the sum of its entries', async () => {
    const [wallet, other] = [await makeWallet(A), await makeWallet(A)];
    for (const amount of [10_000, -2_500, -8_000]) await post(A, wallet, { amount });
    await post(A, other, { amount: 40 });

    const balances = await ledger().balances(await scopeOf(A));

    expect([balances.get(wallet), balances.get(other)]).toEqual([-500n, 40n]);
  });

  it('adds up past what a number counts exactly', async () => {
    const wallet = await makeWallet(A);
    for (let entry = 0; entry < 2; entry += 1) await post(A, wallet, { amount: Number.MAX_SAFE_INTEGER });

    const balances = await ledger().balances(await scopeOf(A));

    expect(balances.get(wallet)).toBe(2n * BigInt(Number.MAX_SAFE_INTEGER));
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

  it('writes nothing when the caller rolls back', async () => {
    const wallet = await makeWallet(A);

    const rolledBack = inTransaction(A, async (tx) => {
      const entry = { walletId: wallet, type: 'spend', amount: -10, currency: 'DZD', occurredAt: new Date() } as const;
      await ledger().postToOpenWallet(tx, entry);
      throw new Error('the caller failed');
    });

    await expect(rolledBack).rejects.toThrow('the caller failed');
    expect(await entriesOf(A, wallet)).toEqual([]);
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
    expect((await ledger().balances(await scopeOf(B))).get(wallet)).toBe(700n);
  });
});
