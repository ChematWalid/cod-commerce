import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { BACK, byHandKit, type Counted, GONE, LOCK_ORDER_SQL, said } from './by-hand-kit';
import { orderStockSuite } from './order-stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(477);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const { counting, deleted, countedSince, foundWithADeletedProduct } = byHandKit(suite, dispatching, orders);
const { kit, doubts, stock, count, reasonsOf } = counting;
const reads = stockReadsKit(dispatching);

type Found = Awaited<ReturnType<typeof foundWithADeletedProduct>>;

const PUT_BACK = ['return_restocked', 'in', 2];
const ASKED_AGAIN = [409, 'carriers.parcel-counted-since'];

const historyOf = ({ order }: Found) =>
  kit.sql<{ counted: unknown }>(
    `SELECT payload->'atLastCount' AS counted FROM order_event
     WHERE "codOrderId" = $1 AND payload->'changedFields' ? 'parcelHandledGoodsBack'`,
    [order.codOrderId],
  );

describe('goods that came back from a parcel dealt with by hand', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['counted 8 without them, they came back later', 8, false, [PUT_BACK]],
    ['counted 10 with them, they were back already', 10, true, []],
  ] as const)('%s: the shelf has 10', async (title, counted, wasBack, lines) => {
    const parcel = await foundWithADeletedProduct(title, counted);
    const asked = await countedSince(parcel);
    expect(asked).toMatchObject([{ variantId: parcel.kept[0]?.variantId, name: expect.any(String) as unknown }]);

    const answer = await parcel.answer(said(asked, wasBack));

    expect(answer.status, answer.text).toBe(200);
    await parcel.expectShelves([10, 10]);
    expect(await reasonsOf(parcel.order)).toEqual(lines);
    expect(await historyOf(parcel)).toEqual([{ counted: [{ name: asked[0]?.name, wasBack }] }]);
  });

  it('are asked about only when somebody counted since', async () => {
    const parcel = await foundWithADeletedProduct('Nobody counted');

    const asked = await countedSince(parcel);
    const answer = await parcel.answer(BACK);

    expect([asked, answer.status]).toEqual([[], 200]);
    await parcel.expectShelves([10, 10]);
  });

  it('are judged for each product by itself', async () => {
    const parcel = await foundWithADeletedProduct('Counted on two days', 8, 10);
    const asked = await countedSince(parcel);
    const isFirst = ({ variantId }: Counted[number]) => variantId === parcel.kept[0]?.variantId;

    const answer = await parcel.answer(said(asked, ...asked.map((counted) => !isFirst(counted))));

    expect(answer.status, answer.text).toBe(200);
    await parcel.expectShelves([10, 10, 10]);
    expect(await reasonsOf(parcel.order)).toEqual([PUT_BACK]);
  });
});

describe('goods of a product that left the catalogue', { timeout: TEST_TIMEOUT_MS }, () => {
  const byCatalogue = async (variantId: string): Promise<void> => {
    const [row] = await kit.sql<{ productId: number }>('SELECT "productId" FROM product_variant WHERE id = $1', [
      variantId,
    ]);
    const answer = await dispatching.api().rest('DELETE', `/catalog/products/${String(row?.productId)}`);
    expect(answer.status, answer.text).toBeLessThan(300);
  };

  it.each([
    ['its option was removed', deleted],
    ['the whole product was deleted', byCatalogue],
  ] as const)('come back as 2 worth 1,800 when %s, and leave by a write-off', async (title, leave) => {
    const lost = await counting.givenBack(title, 0);
    await leave(lost.variantId);
    await doubts.takeOver();
    const rowsOf = async () => (await reads.listed()).filter(({ variantId }) => variantId === lost.variantId);
    const [before, hidden] = [(await reads.summary()).onShelf, await rowsOf()];
    const asked = await countedSince(lost);

    const answer = await doubts.settle(lost.order, { parcelId: lost.parcelId, ...said(asked, false) });
    const [after, rows] = [(await reads.summary()).onShelf, await rowsOf()];
    const writtenOff = await stock.adjust(lost.itemId, { delta: -2, reason: 'theft_or_loss' });

    expect([hidden, asked.map(({ variantId }) => variantId)]).toEqual([[], [lost.variantId]]);
    expect(answer.status, answer.text).toBe(200);
    expect(rows).toMatchObject([{ isRemoved: true, hasOtherOptions: false, onHand: 2, sellable: 0, price: 900 }]);
    expect([after.units - before.units, Number(after.value) - Number(before.value)]).toEqual([2, 1_800]);
    expect(writtenOff.status, writtenOff.text).toBe(200);
    expect(await rowsOf()).toEqual([]);
    await kit.expectBooksToAgree(lost.variantId);
  });
});

describe('an answer that does not fit the counts there are', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['none', () => BACK],
    ['one is missing', (asked: Counted) => said(asked, false)],
    [
      'one is about a product nobody asked about',
      (asked: Counted) => said([...asked, { ...asked[0], variantId: '1' } as Counted[number]], false, false, false),
    ],
    [
      'one is about an older count',
      (asked: Counted) =>
        said(
          asked.map((one) => ({ ...one, countedAt: '2026-01-01T00:00:00.000Z' })),
          false,
          false,
        ),
    ],
  ] as const)('%s: refused with the questions, and nothing is written', async (title, wrong) => {
    const parcel = await foundWithADeletedProduct(`Wrong answer, ${title}`, 8, 8);
    const asked = await countedSince(parcel);

    const refused = await parcel.answer(wrong(asked));

    expect([refused.status, refused.body['code']]).toEqual(ASKED_AGAIN);
    expect(refused.body['countedSince']).toEqual(asked);
    await parcel.expectShelves([8, 8, 10]);
    expect(await historyOf(parcel)).toEqual([]);
    expect(await countedSince(parcel)).toEqual(asked);
  });

  it('is refused when somebody counted again after the dialog opened', async () => {
    const parcel = await foundWithADeletedProduct('Counted meanwhile', 8);
    const before = await countedSince(parcel);
    await count(parcel.kept[0]?.itemId ?? '', 2);

    const refused = await parcel.answer(said(before, false));
    const now = await countedSince(parcel);
    await parcel.expectShelves([10, 10]);
    const answer = await parcel.answer(said(now, true));

    expect([refused.status, refused.body['code'], refused.body['countedSince']]).toEqual([...ASKED_AGAIN, now]);
    expect(now[0]?.countedAt).not.toBe(before[0]?.countedAt);
    expect(answer.status, answer.text).toBe(200);
    await parcel.expectShelves([10, 10]);
  });

  it('is not accepted with "they did not come back"', async () => {
    const parcel = await foundWithADeletedProduct('Gone with answers', 8);
    const asked = await countedSince(parcel);

    const refused = await parcel.answer({ ...said(asked, true), ...GONE });

    expect(refused.status).toBe(422);
    await parcel.expectShelves([8, 10]);
  });
});

describe('two members with different answers at once', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['later first', [false, true], 10],
    ['already back first', [true, false], 8],
  ] as const)('%s: one answer stands', async (title, turns, left) => {
    const parcel = await foundWithADeletedProduct(`Two answers, ${title}`, 8);
    const asked = await countedSince(parcel);

    const answers = await kit.whileHeld(
      LOCK_ORDER_SQL,
      parcel.order.orderId,
      turns.map((wasBack) => () => parcel.answer(said(asked, wasBack))),
    );

    expect(answers.map((one) => (one.status === 'fulfilled' ? one.value.status : one.status))).toEqual([200, 409]);
    await parcel.expectShelves([left, 10]);
  });
});
