import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  EXPENSE_CORRECTIONS,
  type CorrectBookedAmountService,
} from '../../application/costs/correct-booked-amount.service';
import { costsKit, idOf } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(976);
const { a, app, newId, inTransaction, store, holding, listed, correctExpense, entriesOf } = kit;
const { add, bookedOf, entryIdOf } = costsKit(kit);
const { refusedWithoutAWrite } = refusalsKit(kit);

beforeAll(async () => {
  await store().asOwner(a());
});

const booked = async () => {
  const walletId = await holding(50_000);
  const expenseId = await add({ walletId });
  return { walletId, expenseId, entryId: await entryIdOf(expenseId) };
};
const note = 'the bill said less';

describe('correcting a booked cost', () => {
  it('gives the wallet the difference back and keeps the day', async () => {
    const { walletId, expenseId, entryId } = await booked();

    const id = idOf(await correctExpense(entryId, { amount: 18_000, note }));

    const [entry] = await bookedOf(expenseId);
    expect(entry).toMatchObject({ bookedAmount: 20_000, amount: 18_000, corrections: [{ id, amount: -2_000, note }] });
    expect((await entriesOf(walletId)).at(-1)).toMatchObject({
      ...{ type: 'expense-correction', amount: '2000', groupId: id, note },
    });
    expect(
      await kit.sql('SELECT "dueOn"::text AS day FROM expense_entry WHERE id = ANY($1::bigint[])', [[id, entryId]]),
    ).toEqual([{ day: entry?.dueOn }, { day: entry?.dueOn }]);
  });

  it('to 0 cancels it', async () => {
    const { walletId, expenseId, entryId } = await booked();

    idOf(await correctExpense(entryId, { amount: 0, note }));

    expect((await bookedOf(expenseId))[0]?.amount).toBe(0);
    expect((await listed(walletId))?.balance).toBe('50000');
  });

  it('to what it already is writes nothing', async () => {
    const { expenseId, entryId } = await booked();

    const answer = await correctExpense(entryId, { amount: 20_000, note });

    expect([answer.status, answer.body]).toEqual([201, { id: null }]);
    expect((await bookedOf(expenseId))[0]?.corrections).toEqual([]);
  });

  it.each([
    ['below 0', { amount: -1, note }],
    ['without a note', { amount: 1 }],
    ['with an empty note', { amount: 1, note: ' ' }],
  ])('%s is refused', async (_case, body) => {
    const { entryId } = await booked();

    await refusedWithoutAWrite(() => correctExpense(entryId, body), 422);
  });

  it('is refused on a correction', async () => {
    const { entryId } = await booked();
    const correctionId = idOf(await correctExpense(entryId, { amount: 1, note }));

    const answer = await refusedWithoutAWrite(() => correctExpense(correctionId, { amount: 0, note }), 404);

    expect(answer.body).toMatchObject({ code: C.EXPENSE_ENTRY_NOT_FOUND });
  });

  it('names the archived wallet it would move, and changes nothing', async () => {
    const { walletId, entryId } = await booked();
    idOf(await kit.record({ kind: 'spend', walletId, amount: 30_000 }));
    expect((await kit.update(walletId, { archived: true })).status).toBe(200);

    const answer = await refusedWithoutAWrite(() => correctExpense(entryId, { amount: 0, note }), 409);

    expect(answer.body).toMatchObject({ code: C.WALLET_ARCHIVED });
    expect(answer.text).toContain(walletId);
  });

  it('twice at once ends at the last amount, never below 0', async () => {
    const { walletId, expenseId, entryId } = await booked();
    const correctTo = (amount: number) => (tx: Parameters<Parameters<typeof inTransaction>[1]>[0]) =>
      app()
        .get<CorrectBookedAmountService>(EXPENSE_CORRECTIONS)
        .correct({ scope: tx, actorId: undefined }, entryId, { amount, note }, { key: newId(), bodyHash: 'body' });
    const first = await heldTransaction(kit, a().businessId, correctTo(0));
    const second = inTransaction(a().businessId, correctTo(5_000));
    await untilWaiting(kit);
    await first.commit();
    await second;

    expect((await bookedOf(expenseId))[0]).toMatchObject({
      ...{ amount: 5_000, corrections: [{ amount: -20_000 }, { amount: 5_000 }] },
    });
    expect((await listed(walletId))?.balance).toBe('45000');
  });
});
