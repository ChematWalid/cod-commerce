import { FINANCE_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import type { OperationRequest } from '../../application/once';
import { RecordMovementService } from '../../application/wallets/record-movement.service';
import { SetBalanceService } from '../../application/wallets/set-balance.service';
import { WalletAdminService } from '../../application/wallets/wallet-admin.service';
import { WALLETS_MAX } from '../../domain/constants';
import { financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(941);
const { app, wallets, ledger, sql, scopeOf, inTransaction, makeWallet, post, newId } = kit;
let business: string;
let other: string;

beforeAll(async () => {
  const { a, b } = await kit.actingAsOwners();
  [business, other] = [a.businessId, b.businessId];
});

const requestOf = (key = newId()): OperationRequest => ({ key, bodyHash: 'body' });
const callerOf = (scope: TenantScope) => ({ scope, actorId: undefined });
const spendIn =
  (walletId: string, request = requestOf()) =>
  (tx: TenantScope) =>
    app().get(RecordMovementService).record(callerOf(tx), { kind: 'spend', walletId, amount: 700 }, request);
const setTo = (walletId: string, actual: number, seen: string) => (tx: TenantScope) =>
  app().get(SetBalanceService).set(callerOf(tx), { walletId, actual, seen, note: 'counted' }, requestOf());
const archive = (walletId: string) => (tx: TenantScope) =>
  app().get(WalletAdminService).change(callerOf(tx), walletId, { archived: true }, requestOf());
const balanceOf = async (walletId: string) => (await ledger().balances(await scopeOf(business))).get(walletId)?.balance;
const entriesOf = (walletId: string) =>
  sql<{ id: string }>('SELECT id::text FROM wallet_transaction WHERE "walletId" = $1', [walletId]);
const isArchived = async (walletId: string): Promise<boolean> => {
  const [row] = await sql<{ archivedAt: Date | null }>('SELECT "archivedAt" FROM wallet WHERE id = $1', [walletId]);
  return row?.archivedAt instanceof Date;
};

describe('two requests at once', () => {
  it('the second of two counts of one wallet is refused with the balance the first left', async () => {
    const walletId = await makeWallet(business);
    await post(business, walletId, { amount: 9_500 });
    const first = await heldTransaction(kit, business, setTo(walletId, 12_000, '9500'));
    const refused = expect(inTransaction(business, setTo(walletId, 8_000, '9500'))).rejects.toMatchObject({
      ...{ code: C.BALANCE_CHANGED, details: { wallet: { id: walletId, balance: '12000' } } },
    });
    await untilWaiting(kit);
    await first.commit();
    await refused;

    expect(await balanceOf(walletId)).toBe(12_000n);
  });

  it('one idempotency key writes one entry and answers its id to both', async () => {
    const [walletId, request] = [await makeWallet(business), requestOf()];
    const first = await heldTransaction(kit, business, spendIn(walletId, request));
    const second = inTransaction(business, spendIn(walletId, request));
    await untilWaiting(kit);
    await first.commit();

    expect(await second).toEqual({ id: first.result.id, isNew: false });
    expect(await entriesOf(walletId)).toEqual([{ id: first.result.id }]);
  });

  it('the waiting one writes the entry when the first rolls back', async () => {
    const [walletId, request] = [await makeWallet(business), requestOf()];
    const first = await heldTransaction(kit, business, spendIn(walletId, request));
    const second = inTransaction(business, spendIn(walletId, request));
    await untilWaiting(kit);
    await first.rollBack();

    const { id, isNew } = await second;

    expect(isNew).toBe(true);
    expect(await entriesOf(walletId)).toEqual([{ id }]);
  });
});

describe('the last free place for a wallet', () => {
  const create = (tx: TenantScope) =>
    app().get(WalletAdminService).create(callerOf(tx), { name: 'Safe', currency: 'DZD' }, requestOf());

  it('goes to one of two requests at once', async () => {
    await inTransaction(other, (tx) => wallets().ensureDefault(tx));
    for (let made = 2; made < WALLETS_MAX; made += 1) await makeWallet(other);
    const first = await heldTransaction(kit, other, create);
    const refused = expect(inTransaction(other, create)).rejects.toMatchObject({ code: C.WALLET_LIMIT_REACHED });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await wallets().all(await scopeOf(other))).toHaveLength(WALLETS_MAX);
  });
});

describe('archiving a wallet at the same time as', () => {
  it('a post that comes second: it waits, then is refused, and no entry lands on the archived wallet', async () => {
    const walletId = await makeWallet(business);
    const archiving = await heldTransaction(kit, business, archive(walletId));
    const refused = expect(inTransaction(business, spendIn(walletId))).rejects.toMatchObject({
      code: C.WALLET_ARCHIVED,
    });
    await untilWaiting(kit);
    await archiving.commit();

    await refused;
    expect([await entriesOf(walletId), await isArchived(walletId)]).toEqual([[], true]);
  });

  it('a post that comes first: the archive waits, then finds the wallet is not empty', async () => {
    const walletId = await makeWallet(business);
    const posting = await heldTransaction(kit, business, spendIn(walletId));
    const refused = expect(inTransaction(business, archive(walletId))).rejects.toMatchObject({
      code: C.WALLET_NOT_EMPTY,
    });
    await untilWaiting(kit);
    await posting.commit();

    await refused;
    expect([(await entriesOf(walletId)).length, await isArchived(walletId)]).toEqual([1, false]);
  });

  it('a new use of the wallet: it waits, then finds the wallet archived', async () => {
    const walletId = await makeWallet(business);
    const archiving = await heldTransaction(kit, business, archive(walletId));
    const using = inTransaction(business, (tx) => wallets().lock(tx, [walletId], 'share'));
    await untilWaiting(kit);
    await archiving.commit();

    expect(await using).toMatchObject([{ id: walletId, archivedAt: expect.any(Date) as Date }]);
  });
});
