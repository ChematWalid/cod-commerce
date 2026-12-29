import { FINANCE_ERROR_CODES as C, type RefundsView, type RefundState, type RefundView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { DueMissingError } from '../../domain/dues/due-errors';
import { DueRepository } from '../../infrastructure/dues/due.repository';
import { financeApiKit } from './finance-api-kit';
import { refundsKit } from './refunds-kit';

const kit = financeApiKit(959);
const { a, store, refunds, enter, made } = kit;
const { dueWith } = refundsKit(kit);

beforeAll(async () => {
  await store().asOwner(a());
});

const inList = async (state: RefundState, id: string): Promise<RefundView | undefined> => {
  const answer = await refunds({ state, limit: '100' });
  expect(answer.status, answer.text).toBe(200);
  return (answer.body as RefundsView).rows.find((row) => row.id === id);
};
const listsOf = async (id: string): Promise<readonly RefundState[]> => {
  const states = ['owed', 'overpaid', 'settled', 'to-review'] as const;
  const found = await Promise.all(
    states.map(async (state) => ((await inList(state, id)) === undefined ? [] : [state])),
  );
  return found.flat();
};

async function workedOutAt(first: number) {
  let proposed = first;
  const id = await dueWith(a(), [{ kind: 'proposal', amount: first }]);
  const walletId = await made();
  const app = (amount: number) =>
    kit.inTransaction(a().businessId, async (tx) => {
      const dues = kit.app().get(DueRepository);
      const due = await dues.lockRefund(tx, id);
      if (due === null) throw new DueMissingError();
      await dues.append(tx, due, { kind: 'proposal', amount, occurredAt: new Date() });
      proposed = amount;
    });
  const entered = async (body: Readonly<Record<string, unknown>>): Promise<void> => {
    const answer = await enter(id, body);
    expect(answer.status, answer.text).toBe(201);
  };
  const staff = (amount: number) => entered({ kind: 'amount', amount, seen: proposed, note: 'agreed on the phone' });
  const pay = (amount: number) =>
    entered({ kind: 'payment', amount, walletId, method: 'cash', occurredAt: '2026-01-15T10:00:00Z' });
  return { id, app, staff, pay };
}

describe('the ceiling staff set on a refund, on real rows (ruling 38)', () => {
  it('is gone once staff choose the full amount: the refund follows the worked-out one again', async () => {
    const { id, app, staff } = await workedOutAt(3_000);
    await app(500);
    await staff(300);
    await staff(500);
    await app(3_000);

    expect(await inList('owed', id)).toMatchObject({ left: 3_000, toReview: false, ceiling: null });
    expect(await listsOf(id)).toEqual(['owed']);
  });

  it('holds when more is worked out, is to look at, and is not among the settled once it is paid', async () => {
    const { id, app, staff, pay } = await workedOutAt(500);
    await staff(300);
    await app(3_000);

    expect(await listsOf(id)).toEqual(['owed', 'to-review']);
    expect(await inList('to-review', id)).toMatchObject({
      ...{ proposed: 3_000, amount: 300, left: 300, toReview: true },
      ceiling: { amount: 300, actorId: expect.any(String) as string, setAt: expect.any(String) as string },
    });
    expect((await refunds({ state: 'to-review' })).body).toMatchObject({ total: null });
    await pay(300);

    expect(await listsOf(id)).toEqual(['to-review']);
  });

  it.each([
    ['nothing was paid', 0, 'owed', 100],
    ['300 were paid', 300, 'overpaid', -200],
  ] as const)('is to look at when less is worked out, until staff choose it: %s', async (_case, paid, state, left) => {
    const { id, app, staff, pay } = await workedOutAt(500);
    await staff(300);
    if (paid > 0) await pay(paid);
    await app(100);
    expect(await listsOf(id)).toEqual([state, 'to-review']);

    await staff(100);

    expect(await listsOf(id)).toEqual([state]);
    expect(await inList(state, id)).toMatchObject({ amount: 100, left, toReview: false, ceiling: null });
  });

  it('is refused with the refund as it is now when staff saw another amount, and saved once they saw this one', async () => {
    const { id, app, staff } = await workedOutAt(500);
    await app(3_000);

    const answer = await enter(id, { kind: 'amount', amount: 500, seen: 500, note: 'agreed on the phone' });

    expect(answer.status).toBe(409);
    const refund = await inList('owed', id);
    expect(answer.body).toMatchObject({ code: C.REFUND_CHANGED, refund });
    expect(refund).toMatchObject({ proposed: 3_000, left: 3_000, ceiling: null });
    expect(refund?.entries.map(({ kind }) => kind)).toEqual(['proposal', 'proposal']);
    await staff(500);

    expect(await inList('owed', id)).toMatchObject({ left: 500, toReview: false, ceiling: { amount: 500 } });
  });
});
