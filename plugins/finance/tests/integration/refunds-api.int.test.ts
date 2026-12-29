import { FINANCE_ERROR_CODES as C, type PostedView, type RefundsView, type RefundView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { refusalOf } from './collections-kit';
import { financeApiKit } from './finance-api-kit';
import { heldOrdersKit } from './held-orders-kit';
import { refundsKit } from './refunds-kit';

const JANUARY = '2026-01-15T10:00:00.000Z';
const kit = financeApiKit(957);
const { a, b, store, sql, refunds, enter, made, entriesOf } = kit;
const { placed } = heldOrdersKit(kit, 957_000);
const { dueWith } = refundsKit(kit);

beforeAll(async () => {
  await store().asOwner(a());
});

const owed = (amount: number, dueAt?: Date, codOrderId?: string) =>
  dueWith(a(), [{ kind: 'proposal', amount }], dueAt, codOrderId);
const listOf = async (query: Readonly<Record<string, string>> = {}): Promise<RefundsView> => {
  const answer = await refunds(query);
  expect(answer.status, answer.text).toBe(200);
  return answer.body as RefundsView;
};
const standing = async (id: string): Promise<RefundView> => {
  for (const state of ['owed', 'overpaid', 'settled']) {
    const row = (await listOf({ state, limit: '100' })).rows.find((refund) => refund.id === id);
    if (row !== undefined) return row;
  }
  throw new Error(`the refund ${id} is in no list`);
};
const payment = (walletId: string, amount: number, change = {}) => ({
  ...{ kind: 'payment', amount, walletId, method: 'cash', occurredAt: JANUARY },
  ...change,
});
const entered = async (refundId: string, body: Readonly<Record<string, unknown>>): Promise<PostedView> => {
  const answer = await enter(refundId, body);
  expect(answer.status, answer.text).toBe(201);
  return answer.body as PostedView;
};

describe('paying refunds', () => {
  it('settles 500 in two parts, out of the wallet on the day given, and refuses one dinar more', async () => {
    const [refundId, walletId] = [await owed(500), await made()];

    const { id } = await entered(refundId, payment(walletId, 200, { note: 'at the shop' }));
    expect(refusalOf(await enter(refundId, payment(walletId, 301)))).toEqual([409, C.MORE_THAN_OWED]);
    const last = await entered(refundId, payment(walletId, 300, { method: 'bank-transfer' }));

    expect(last.isOverdrawn).toBe(true);
    expect(await standing(refundId)).toMatchObject({
      state: 'settled',
      proposed: 500,
      amount: 500,
      paid: 500,
      left: 0,
    });
    expect(await entriesOf(walletId)).toMatchObject([
      { type: 'buyer-refund', amount: '-200', groupId: id, note: 'at the shop' },
      { type: 'buyer-refund', amount: '-300', groupId: last.id },
    ]);
    const days = await sql<{ occurredAt: Date; storeId: string }>(
      'SELECT "occurredAt", "storeId"::text FROM wallet_transaction WHERE "walletId" = $1',
      [walletId],
    );
    expect(days).toEqual([1, 2].map(() => ({ occurredAt: new Date(JANUARY), storeId: a().stores[0].id })));
  });

  it('refuses a day that has not come, and a wallet in another currency', async () => {
    const [refundId, walletId, dollars] = [await owed(500), await made(), await made({ currency: 'USD' })];
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();

    expect(refusalOf(await enter(refundId, payment(walletId, 100, { occurredAt: tomorrow })))).toEqual([
      ...[422, C.DATE_IN_FUTURE],
    ]);
    expect(refusalOf(await enter(refundId, payment(dollars, 100)))).toEqual([422, C.CURRENCY_MISMATCH]);
    expect(await standing(refundId)).toMatchObject({ paid: 0, left: 500 });
  });

  it('answers a repeated request with the first payment, and refuses its key for another body', async () => {
    const [refundId, walletId] = [await owed(500), await made()];
    const idempotencyKey = '6f1f7c52-6a53-4f0e-8c5c-1f3f0d1a2b3c';

    const first = await entered(refundId, payment(walletId, 200, { idempotencyKey }));
    const again = await entered(refundId, payment(walletId, 200, { idempotencyKey }));

    expect(again.id).toBe(first.id);
    expect(refusalOf(await enter(refundId, payment(walletId, 100, { idempotencyKey })))).toEqual([
      ...[422, C.IDEMPOTENCY_KEY_REUSED],
    ]);
    expect(await standing(refundId)).toMatchObject({ paid: 200, left: 300 });
  });
});

describe('correcting a payment', () => {
  it('puts 200 back in the wallet, dated like the payment in both rows, and reopens the refund', async () => {
    const [refundId, walletId] = [await owed(500), await made()];
    const { id: correctsId } = await entered(refundId, payment(walletId, 500));
    const correction = { kind: 'correction', correctsId, amount: 200, note: 'typed twice' };

    expect(refusalOf(await enter(refundId, { ...correction, occurredAt: JANUARY }))).toEqual([422, C.INVALID_INPUT]);
    const { id } = await entered(refundId, correction);
    expect(refusalOf(await enter(refundId, { ...correction, amount: 301 }))).toEqual([
      ...[409, C.CORRECTION_ABOVE_PAYMENT],
    ]);

    const refund = await standing(refundId);
    expect(refund).toMatchObject({ state: 'owed', paid: 300, left: 200 });
    expect(refund.entries).toMatchObject([
      { kind: 'proposal', amount: 500 },
      { id: correctsId, kind: 'payment', amount: 500, walletId, method: 'cash', occurredAt: JANUARY },
      { id, kind: 'correction', amount: 200, correctsId, occurredAt: JANUARY, note: 'typed twice' },
    ]);
    const moved = await sql('SELECT amount::text, "occurredAt" FROM wallet_transaction WHERE "groupId" = $1', [id]);
    expect(moved).toEqual([{ amount: '200', occurredAt: new Date(JANUARY) }]);
  });

  it('names a payment of the same refund', async () => {
    const [refundId, other, walletId] = [await owed(500), await owed(500), await made()];
    const { id: correctsId } = await entered(other, payment(walletId, 100));

    const answer = await enter(refundId, { kind: 'correction', correctsId, amount: 1, note: 'wrong one' });

    expect(refusalOf(answer)).toEqual([404, C.REFUND_PAYMENT_NOT_FOUND]);
  });
});

describe('changing what is refunded', () => {
  const change = (amount: number) => ({ kind: 'amount', amount, seen: 500, note: 'agreed on the phone' });

  it('lowers 500 to 300 and raises it back, never above, never below what is paid', async () => {
    const [refundId, walletId] = [await owed(500), await made()];

    await entered(refundId, change(300));
    expect(await standing(refundId)).toMatchObject({ proposed: 500, amount: 300, left: 300 });
    await entered(refundId, change(500));
    expect(refusalOf(await enter(refundId, change(501)))).toEqual([422, C.REFUND_ABOVE_PROPOSAL]);
    await entered(refundId, payment(walletId, 200));
    expect(refusalOf(await enter(refundId, change(199)))).toEqual([409, C.REFUND_BELOW_PAID]);

    expect(await standing(refundId)).toMatchObject({ amount: 500, paid: 200, left: 300 });
  });

  it('needs a note', async () => {
    const refundId = await owed(500);

    expect(refusalOf(await enter(refundId, { kind: 'amount', amount: 300, seen: 500 }))).toEqual([
      422,
      C.INVALID_INPUT,
    ]);
  });
});

describe('the list of refunds', () => {
  it('is oldest first with the order number and what is owed in all, page by page', async () => {
    await store().asOwner(b());
    const orderId = await placed(b(), { total: 3_000 });
    await sql(`UPDATE cod_order SET "orderNumber" = 'B-77' WHERE id = $1`, [orderId]);
    const proposed = (amount: number, day: string, codOrderId?: string) =>
      dueWith(b(), [{ kind: 'proposal', amount }], new Date(day), codOrderId);
    const newest = await proposed(300, '2026-12-03T10:00:00Z');
    const oldest = await proposed(100, '2026-12-01T10:00:00Z', orderId);
    const middle = await proposed(200, '2026-12-02T10:00:00Z');
    const settled = await dueWith(b(), [
      { kind: 'proposal', amount: 50 },
      { kind: 'payment', amount: 50 },
    ]);
    const overpaid = await dueWith(b(), [
      { kind: 'proposal', amount: 900 },
      { kind: 'payment', amount: 900 },
      { kind: 'proposal', amount: 400 },
    ]);

    const first = await listOf({ limit: '2' });
    const second = await listOf({ limit: '2', cursor: first.nextCursor ?? '' });

    expect(first).toMatchObject({
      rows: [{ id: oldest, codOrderId: orderId, orderNumber: 'B-77', left: 100 }, { id: middle }],
      total: '600',
    });
    expect(second).toMatchObject({ rows: [{ id: newest }], nextCursor: null, total: '600' });
    expect(await listOf({ state: 'settled' })).toMatchObject({ rows: [{ id: settled }], total: '0' });
    expect(await listOf({ state: 'overpaid' })).toMatchObject({ rows: [{ id: overpaid, left: -500 }], total: '-500' });
    await store().asOwner(a());
  });

  it('refuses a state that is none', async () => {
    expect(refusalOf(await refunds({ state: 'to-answer' }))).toEqual([422, C.INVALID_INPUT]);
  });
});

describe('the activity of refunds', () => {
  it("is a row on the order's store that names the entry, never the amount", async () => {
    const [refundId, walletId] = [await owed(500), await made()];
    const { id: paid } = await entered(refundId, payment(walletId, 321, { note: 'for Amine' }));
    const { id: corrected } = await entered(refundId, {
      ...{ kind: 'correction', correctsId: paid, amount: 123, note: 'typed twice' },
    });
    const { id: lowered } = await entered(refundId, { kind: 'amount', amount: 456, seen: 500, note: 'agreed' });

    const rows = await sql<Readonly<Record<string, unknown>>>(
      `SELECT * FROM activity_log WHERE "entityId" = ANY($1) AND "entityType" = 'refund-entry' ORDER BY id`,
      [[paid, corrected, lowered]],
    );

    const row = { storeId: a().stores[0].id, diff: {} };
    expect(rows).toMatchObject([
      { ...row, entityId: paid, action: 'finance.refund.paid' },
      { ...row, entityId: corrected, action: 'finance.refund.payment-corrected' },
      { ...row, entityId: lowered, action: 'finance.refund.amount-changed' },
    ]);
    const told = rows.flatMap((one) => Object.entries(one).filter(([column]) => !/(^id|Id|At)$/.test(column)));
    expect(told.map(([column]) => column)).toEqual(expect.arrayContaining(['summary', 'diff', 'action']));
    expect(JSON.stringify(told)).not.toMatch(/321|123|456|Amine|typed twice|agreed/);
  });
});
