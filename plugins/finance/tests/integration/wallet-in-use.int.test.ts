import { FINANCE_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { type AddedExpense, AddExpenseService } from '../../application/costs/add-expense.service';
import { WalletAdminService } from '../../application/wallets/wallet-admin.service';
import { costsKit, dayFromToday, idOf } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(981);
const { a, app, newId, inTransaction, store, made, update, listed, changeExpense, stopExpense } = kit;
const { add } = costsKit(kit);
const { refusedWithoutAWrite } = refusalsKit(kit);
const coming = dayFromToday(5);

beforeAll(async () => {
  await store().asOwner(a());
});

const requestOf = () => ({ key: newId(), bodyHash: 'body' });
const adding = (walletId: string) => (tx: TenantScope) => {
  const rent: AddedExpense = {
    ...{ schedule: 'monthly', category: 'rent', name: 'Rent', amount: 20_000, startsOn: coming },
    ...{ storeId: null, productId: null, walletId },
  };
  return app()
    .get(AddExpenseService)
    .add({ scope: tx, actorId: undefined }, rent, requestOf(), () => undefined);
};
const archiving = (walletId: string) => (tx: TenantScope) =>
  app().get(WalletAdminService).change({ scope: tx, actorId: undefined }, walletId, { archived: true }, requestOf());

describe('archiving the wallet of a cost', () => {
  it('is refused while something of the cost is still to come, and allowed once it is stopped', async () => {
    const walletId = await made();
    const expenseId = await add({ schedule: 'monthly', startsOn: coming, walletId });

    const refused = await refusedWithoutAWrite(() => update(walletId, { archived: true }), 409);
    expect(refused.body).toMatchObject({ code: C.WALLET_IN_USE });
    idOf(await stopExpense(expenseId, dayFromToday(0)), 200);

    expect((await update(walletId, { archived: true })).status).toBe(200);
  });

  it('is allowed once the cost is paid from elsewhere', async () => {
    const walletId = await made();
    const expenseId = await add({ schedule: 'monthly', startsOn: coming, walletId });

    idOf(await changeExpense(expenseId, { walletId: null }), 200);

    expect((await update(walletId, { archived: true })).status).toBe(200);
  });

  it('while the cost is being added waits, then finds it in use', async () => {
    const walletId = await made();
    const first = await heldTransaction(kit, a().businessId, adding(walletId));
    const refused = expect(inTransaction(a().businessId, archiving(walletId))).rejects.toMatchObject({
      code: C.WALLET_IN_USE,
    });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect((await listed(walletId))?.isArchived).toBe(false);
  });

  it('first makes the new cost wait, then refuses it', async () => {
    const walletId = await made();
    const first = await heldTransaction(kit, a().businessId, archiving(walletId));
    const refused = expect(inTransaction(a().businessId, adding(walletId))).rejects.toMatchObject({
      code: C.WALLET_ARCHIVED,
    });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await kit.sql('SELECT id FROM expense WHERE "walletId" = $1', [walletId])).toEqual([]);
  });
});
