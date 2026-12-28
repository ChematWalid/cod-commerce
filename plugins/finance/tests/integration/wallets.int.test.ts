import { describe, expect, it } from 'vitest';
import { WalletEntity } from '../../infrastructure/wallets/wallet.entity';
import { A, B, financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(939);
const { newId, wallets, ledger, rowsOf, scopeOf, inTransaction, makeWallet, post } = kit;
const defaultOf = (business: string) => inTransaction(business, (tx) => wallets().ensureDefault(tx));

describe('the default wallet', () => {
  it('makes one default wallet when two requests come first at once', async () => {
    const business = newId();
    const first = await heldTransaction(kit, business, (tx) => wallets().ensureDefault(tx));
    const second = defaultOf(business);
    await untilWaiting(kit);
    await first.commit();

    expect((await second).id).toBe(first.result.id);
    expect(await rowsOf(WalletEntity).find(await scopeOf(business))).toMatchObject([
      { id: first.result.id, name: null, currency: 'DZD', isDefault: true, archivedAt: null },
    ]);
  });

  it('is made by the waiting request when the first rolls back', async () => {
    const business = newId();
    const first = await heldTransaction(kit, business, (tx) => wallets().ensureDefault(tx));
    const second = defaultOf(business);
    await untilWaiting(kit);
    await first.rollBack();

    const { id } = await second;

    expect(id).not.toBe(first.result.id);
    expect(await defaultOf(business)).toMatchObject({ id });
  });

  it('renaming the default, or naming another wallet "Cash", moves no automatic entry', async () => {
    const business = newId();
    const { id } = await defaultOf(business);
    const other = await makeWallet(business, { name: 'Cash' });
    await rowsOf(WalletEntity).update(await scopeOf(business), { id }, { name: 'Old drawer' });

    await post(business, (await defaultOf(business)).id, { type: 'stock-purchase', amount: -900 });

    const balances = await ledger().balances(await scopeOf(business));
    expect([balances.get(id)?.balance, balances.get(other)]).toEqual([-900n, undefined]);
  });

  it.each([
    ['a second one', { isDefault: true }, '23505'],
    ['one in another currency', { isDefault: true, currency: 'USD' }, '23514'],
    ['an archived one', { isDefault: true, archivedAt: new Date() }, '23514'],
    ['a wallet of one store', { storeId: '5' }, '23514'],
  ] as const)('refuses %s', async (_case, values, code) => {
    await defaultOf(A);

    await expect(makeWallet(A, values)).rejects.toMatchObject({ driverError: { code } });
  });
});

describe('locking wallets', () => {
  it('answers the open and archived wallets of the business alone, by ascending id', async () => {
    const [first, second] = [await makeWallet(A), await makeWallet(A, { archivedAt: new Date() })];
    const ofB = await makeWallet(B);

    const locked = await inTransaction(A, (tx) => wallets().lock(tx, [second, ofB, first], 'update'));

    expect(locked.map(({ id }) => id)).toEqual([first, second]);
  });

  it('makes a post wait for the archive in progress, which then refuses it', async () => {
    const id = await makeWallet(A);
    const archive = await heldTransaction(kit, A, async (tx) => {
      await wallets().lock(tx, [id], 'update');
      await rowsOf(WalletEntity).update(tx, { id }, { archivedAt: new Date() });
    });
    const posted = expect(post(A, id)).rejects.toMatchObject({ code: 'finance.wallet-archived' });
    await untilWaiting(kit);
    await archive.commit();

    await posted;
    expect((await ledger().balances(await scopeOf(A))).has(id)).toBe(false);
  });
});
