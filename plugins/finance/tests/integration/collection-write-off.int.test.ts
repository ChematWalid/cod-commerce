import { randomUUID } from 'node:crypto';
import { type CollectionPreviewView, type CollectionsView, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { collectionsKit, refusalOf } from './collections-kit';
import { refusalsKit } from './refusals-kit';

const kit = collectionsKit(852);
const {
  a,
  cashOf,
  collect,
  collected,
  fee,
  keyOf,
  made,
  newCarrier,
  order,
  ordersOf,
  payouts,
  previewCollection,
  store,
  undoCollection,
} = kit;
const { refusedWithoutAWrite } = refusalsKit(kit);

const VIEW = 'finance.carrier-cash.view';
const NOTE = 'the courier says so';
const asCollector = () => store().signInAsMember(a(), ['finance.collections.record', VIEW]);
const asOwner = () => store().asOwner(a());
const other = (amount: number) => ({ category: 'other', amount });
const fees = (amount: number) => ({ category: 'delivery-fees', amount });
const before = (amount: number) => ({ category: 'before-tracking', amount });

async function holding(...totals: readonly number[]) {
  await asOwner();
  const [carrier, walletId] = [await newCarrier(), await made()];
  for (const total of totals) await order(a(), carrier, total);
  return { carrier, walletId, body: { deliveryAgentId: carrier, walletId, heldKey: await keyOf(carrier) } };
}

describe('a payout recorded by a member who may not correct what a carrier owes', () => {
  it.each<[string, object]>([
    ['goes into no wallet', { walletId: null }],
    ['brings nothing, for another reason', { amount: 0, differences: [other(-7_000)] }],
    ['brings nothing, for its fees', { amount: 0, differences: [fees(-7_000)] }],
    ['brings 1 DA, the rest for another reason', { amount: 1, differences: [other(-6_999)] }],
    ['hides what it takes off', { amount: 6_999, differences: [other(-7_000), before(6_999)] }],
  ])('is refused when it %s, and the owner needs only a note', async (_case, change) => {
    const { body } = await holding(7_000);
    await asCollector();
    const refused = await refusedWithoutAWrite(() => collect({ ...body, ...change, note: NOTE }), 403);
    await asOwner();
    const unwritten = await refusedWithoutAWrite(() => collect({ ...body, ...change }), 422);

    expect([refusalOf(refused), refusalOf(unwritten)]).toEqual([
      [403, C.WRITE_OFF_NOT_ALLOWED],
      [422, C.WRITE_OFF_NOTE_REQUIRED],
    ]);
    expect((await collect({ ...body, ...change, note: NOTE })).status).toBe(201);
  });

  it.each<[string, object]>([
    ['a small difference for another reason', { amount: 6_950, differences: [other(-50)] }],
    ['fees above the money', { amount: 1_000, differences: [fees(-6_000)] }],
  ])('is saved with a note, and not without one: %s', async (_case, change) => {
    const { body } = await holding(7_000);
    await asCollector();

    const refused = await refusedWithoutAWrite(() => collect({ ...body, ...change }), 422);

    expect(refused.body).toMatchObject({ code: C.WRITE_OFF_NOTE_REQUIRED });
    expect((await collect({ ...body, ...change, note: NOTE })).status).toBe(201);
  });

  it.each([
    [200, 1_000],
    [300, 0],
  ])('is saved without a note when ten return fees of %i leave %i to hand over', async (charge, received) => {
    const { carrier, walletId } = await holding(1_500, 1_500);
    for (let returned = 0; returned < 10; returned += 1) await fee(a(), carrier, charge);
    await asCollector();

    const collection = await collected(carrier, { walletId, amount: received, note: undefined });

    expect(collection).toMatchObject({ charges: charge * 10, receivedAmount: received, difference: 0 });
  });

  it('is judged again after an undo, and gets a payout of the owner back for the same request', async () => {
    const { carrier, body } = await holding(7_000);
    const writtenOff = { ...body, amount: 0, differences: [other(-7_000)], note: NOTE, idempotencyKey: randomUUID() };
    const first = await collect(writtenOff);
    await asCollector();
    const again = await collect(writtenOff);
    await asOwner();
    expect((await undoCollection((first.body as { id: string }).id)).status).toBe(201);
    const heldKey = await keyOf(carrier);
    await asCollector();

    const anew = await collect({ ...writtenOff, heldKey, idempotencyKey: randomUUID() });

    expect([first.status, again.body]).toEqual([201, first.body]);
    expect(refusalOf(anew)).toEqual([403, C.WRITE_OFF_NOT_ALLOWED]);
  });

  it('is told while typing that another member has to record it, and the owner that it needs a note', async () => {
    const { carrier, body } = await holding(7_000);
    const typed = { deliveryAgentId: carrier, heldKey: body.heldKey, walletId: null };
    const needsOf = async () => {
      const { needsNote, isAllowed } = (await previewCollection(typed)).body as CollectionPreviewView;
      return { needsNote, isAllowed };
    };
    await asCollector();
    const collector = await needsOf();
    await asOwner();

    expect([collector, await needsOf()]).toEqual([
      { needsNote: true, isAllowed: false },
      { needsNote: true, isAllowed: true },
    ]);
  });
});

describe('parcels a carrier will never pay, recorded by that member', () => {
  const PRICE = 3_500;
  const TEN = Array.from({ length: 10 }, () => PRICE);
  const unpaid = (orderIds: readonly string[]) => ({
    ...{ category: 'missing-parcels', amount: -PRICE * orderIds.length, orderIds },
  });
  const holdingTen = async () => {
    const { carrier, walletId, body } = await holding(...TEN);
    const ids = (await ordersOf(carrier, { limit: '20' })).rows.map(({ id }) => id);
    await asCollector();
    return { carrier, walletId, body, ids };
  };

  it('are refused above the money that comes in, and can be left out instead', async () => {
    const { carrier, body, ids } = await holdingTen();
    const nine = ids.slice(1);

    const refused = await refusedWithoutAWrite(
      () => collect({ ...body, amount: PRICE, differences: [unpaid(nine)], note: NOTE }),
      403,
    );
    const leftOut = await collect({ ...body, amount: PRICE, leaveOutOrderIds: nine });

    expect(refused.body).toMatchObject({ code: C.WRITE_OFF_NOT_ALLOWED });
    expect(leftOut.status, leftOut.text).toBe(201);
    expect(await cashOf(carrier)).toMatchObject({ held: String(9 * PRICE) });
  });

  it('are saved without a note below it, one in each of several payouts', async () => {
    const { carrier, walletId, ids } = await holdingTen();
    const halves = [ids.slice(0, 5), ids.slice(5)];

    for (const [lost = '', ...paid] of halves) {
      const leaveOutOrderIds = (await ordersOf(carrier, { limit: '20' })).rows
        .map(({ id }) => id)
        .filter((id) => id !== lost && !paid.includes(id));
      const amount = PRICE * paid.length;
      await collected(carrier, { walletId, note: undefined, amount, leaveOutOrderIds, differences: [unpaid([lost])] });
    }

    expect(await cashOf(carrier)).toMatchObject({ held: '0' });
  });

  it('count together with another reason', async () => {
    const { body, ids } = await holdingTen();
    const differences = [unpaid(ids.slice(0, 4)), other(-5_000)];

    const refused = await refusedWithoutAWrite(
      () => collect({ ...body, amount: 10 * PRICE - 19_000, differences, note: NOTE }),
      403,
    );

    expect(refused.body).toMatchObject({ code: C.WRITE_OFF_NOT_ALLOWED });
  });
});

it('shows the note of a payout in the list and in its activity entry', async () => {
  const { carrier } = await holding(7_000);
  const { id } = await collected(carrier, { walletId: null, note: NOTE });

  const { rows } = (await payouts({ limit: '100' })).body as CollectionsView;
  const logged = await kit.sql(`SELECT diff FROM activity_log WHERE "entityId" = $1`, [id]);

  expect(rows.find((row) => row.id === id)).toMatchObject({ note: NOTE });
  expect(logged).toEqual([{ diff: { note: NOTE } }]);
});
