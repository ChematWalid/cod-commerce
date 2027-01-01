import { FINANCE_ERROR_CODES as C, type PermissionKey } from '@cod/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DUE_EXPENSES, type DueExpenses } from '../../domain/ports/due-expenses.port';
import { refusalOf } from './collections-kit';
import { financeApiKit } from './finance-api-kit';
import { BUY_PRICES, EVERY_KEY, refusalsKit } from './refusals-kit';

const kit = financeApiKit(969);
const { a, b, store, outlook } = kit;
const { refusedWithoutAWrite, anonymously, without } = refusalsKit(kit);
const NEEDS: readonly PermissionKey[] = ['finance.wallets.view', BUY_PRICES, 'finance.expenses.view'];
const RENT = { name: 'Rent', category: 'rent', dueOn: '2027-01-03', amount: 20_000 } as const;

beforeAll(async () => {
  await store().asOwner(a());
  await kit.holding(35_000);
  const euros = await kit.made({ currency: 'EUR' });
  await kit.record({ kind: 'add-cash', walletId: euros, amount: 900 });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("what's coming", () => {
  it('is what falls due against the cash of the DZD wallets, asked for one business', async () => {
    const between = vi.spyOn(kit.app().get<DueExpenses>(DUE_EXPENSES), 'between').mockResolvedValue({
      ...{ due: [RENT], withoutWallet: 700n },
    });
    await store().signInAsMember(a(), NEEDS);

    const answer = await outlook('30');

    expect(answer.status, answer.text).toBe(200);
    expect(answer.body).toEqual({
      ...{ cashNow: '35000', due: [RENT], dueTotal: '20000', cashAfter: '15000', dueWithoutWallet: '700' },
    });
    expect(between.mock.calls.map(([scope]) => scope.businessId)).toEqual([a().businessId]);
  });

  it('is empty while nothing is due', async () => {
    await store().asOwner(a());

    expect((await outlook('90')).body).toEqual({
      ...{ cashNow: '35000', due: [], dueTotal: '0', cashAfter: '35000', dueWithoutWallet: '0' },
    });
  });

  it("counts none of another business's cash", async () => {
    await store().asOwner(b());

    expect((await outlook()).body).toMatchObject({ cashNow: '0', cashAfter: '0' });
  });

  it('refuses another number of days', async () => {
    await store().asOwner(a());

    const refused = await refusedWithoutAWrite(() => outlook('8'), 422);

    expect(refusalOf(refused)).toEqual([422, C.INVALID_INPUT]);
  });

  it('refuses a caller who is not signed in', async () => {
    await anonymously();

    await refusedWithoutAWrite(outlook, 403);
  });

  it.each(NEEDS)('refuses a member with every finance key but %s', async (missing) => {
    await without(missing);

    await refusedWithoutAWrite(outlook, 403);
  });

  it('refuses a member with every key on one store of two', async () => {
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);

    await refusedWithoutAWrite(outlook, 403);
  });
});
