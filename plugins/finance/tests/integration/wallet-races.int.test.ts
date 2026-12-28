import { FINANCE_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { OperationRequest } from '../../application/once';
import { RecordMovementService } from '../../application/wallets/record-movement.service';
import { SetBalanceService } from '../../application/wallets/set-balance.service';
import { WalletAdminService } from '../../application/wallets/wallet-admin.service';
import { A, financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(941);
const { app, wallets, ledger, sql, scopeOf, inTransaction, makeWallet, post, newId } = kit;

const requestOf = (key = newId()): OperationRequest => ({ key, bodyHash: 'body' });
const callerOf = (scope: TenantScope) => ({ scope, actorId: undefined });
const spendIn =
  (walletId: string, request = requestOf()) =>
  (tx: TenantScope) =>
    app().get(RecordMovementService).record(callerOf(tx), { kind: 'spend', walletId, amount: 700 }, request);
const setTo = (walletId: string, actual: number) => (tx: TenantScope) =>
  app().get(SetBalanceService).set(callerOf(tx), { walletId, actual, note: 'counted' }, requestOf());
const archive = (walletId: string) => (tx: TenantScope) =>
  app().get(WalletAdminService).change(callerOf(tx), walletId, { archived: true }, requestOf());
const balanceOf = async (walletId: string) => (await ledger().balances(await scopeOf(A))).get(walletId)?.balance;
const entriesOf = (walletId: string) =>
  sql<{ id: string }>('SELECT id::text FROM wallet_transaction WHERE "walletId" = $1', [walletId]);
const isArchived = async (walletId: string): Promise<boolean> => {
  const [row] = await sql<{ archivedAt: Date | null }>('SELECT "archivedAt" FROM wallet WHERE id = $1', [walletId]);
  return row?.archivedAt instanceof Date;
};

describe('two requests at once', () => {
  it('two counts of one wallet end at the last amount, not at the sum of their corrections', async () => {
    const walletId = await makeWallet(A);
    await post(A, walletId, { amount: 9_500 });
    const first = await heldTransaction(kit, A, setTo(walletId, 12_000));
    const second = inTransaction(A, setTo(walletId, 8_000));
    await untilWaiting(kit);
    await first.commit();
    await second;

    expect(await balanceOf(walletId)).toBe(8_000n);
  });

  it('one idempotency key writes one entry and answers its id to both', async () => {
    const [walletId, request] = [await makeWallet(A), requestOf()];
    const first = await heldTransaction(kit, A, spendIn(walletId, request));
    const second = inTransaction(A, spendIn(walletId, request));
    await untilWaiting(kit);
    await first.commit();

    expect(await second).toEqual({ id: first.result.id, isNew: false });
    expect(await entriesOf(walletId)).toEqual([{ id: first.result.id }]);
  });

  it('the waiting one writes the entry when the first rolls back', async () => {
    const [walletId, request] = [await makeWallet(A), requestOf()];
    const first = await heldTransaction(kit, A, spendIn(walletId, request));
    const second = inTransaction(A, spendIn(walletId, request));
    await untilWaiting(kit);
    await first.rollBack();

    const { id, isNew } = await second;

    expect(isNew).toBe(true);
    expect(await entriesOf(walletId)).toEqual([{ id }]);
  });
});

describe('archiving a wallet at the same time as', () => {
  it('a post that comes second: it waits, then is refused, and no entry lands on the archived wallet', async () => {
    const walletId = await makeWallet(A);
    const archiving = await heldTransaction(kit, A, archive(walletId));
    const refused = expect(inTransaction(A, spendIn(walletId))).rejects.toMatchObject({ code: C.WALLET_ARCHIVED });
    await untilWaiting(kit);
    await archiving.commit();

    await refused;
    expect([await entriesOf(walletId), await isArchived(walletId)]).toEqual([[], true]);
  });

  it('a post that comes first: the archive waits, then finds the wallet is not empty', async () => {
    const walletId = await makeWallet(A);
    const posting = await heldTransaction(kit, A, spendIn(walletId));
    const refused = expect(inTransaction(A, archive(walletId))).rejects.toMatchObject({ code: C.WALLET_NOT_EMPTY });
    await untilWaiting(kit);
    await posting.commit();

    await refused;
    expect([(await entriesOf(walletId)).length, await isArchived(walletId)]).toEqual([1, false]);
  });

  it('a new use of the wallet: it waits, then finds the wallet archived', async () => {
    const walletId = await makeWallet(A);
    const archiving = await heldTransaction(kit, A, archive(walletId));
    const using = inTransaction(A, (tx) => wallets().lock(tx, [walletId], 'share'));
    await untilWaiting(kit);
    await archiving.commit();

    expect(await using).toMatchObject([{ id: walletId, archivedAt: expect.any(Date) as Date }]);
  });
});
