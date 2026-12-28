import { ORDER_NOT_FOUND_CODE } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1010);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);

const told = async (order: ConfirmedOrder) =>
  (await kit.historyOf(order)).map(({ reason, direction, quantity }) => [reason, direction, quantity]);
const SENT = ['order_dispatched', 'out', 2];
const LOST = ['parcel_lost', 'out', 2];
const FOUND = ['parcel_lost_reversed', 'in', 2];

describe('the goods of a lost parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  it('leave the carrier as a loss at the price they left with, once', async () => {
    const { variantId, itemId } = await kit.counted('Lost');
    const start = await kit.atCarrier();
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await stock.edit(itemId, { price: 1_500 });

    await kit.markLost(parcelId);
    const unheard = await kit.atCarrier();
    await kit.consume(order);
    await kit.consume(order);

    expect([unheard, await kit.atCarrier()]).toEqual([start, start]);
    expect(await told(order)).toEqual([SENT, LOST]);
    expect((await kit.historyOf(order))[1]).toMatchObject({ unitCost: 900, parcelId });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('are told once when two deliveries hear it at once, before the dispatch was heard', async () => {
    const { variantId } = await kit.counted('Lost before it was heard');
    const { order, parcelId } = await kit.sent(variantId, 2);
    await kit.markLost(parcelId);
    const event = (await kit.publishedOf(order)).find(({ topic }) => topic === 'parcel.status_changed');
    const hear = () => kit.deliver('parcel.status_changed', event?.payload ?? {});

    const heard = await kit.whileHeld('SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE', order.orderId, [hear, hear]);
    await kit.consume(order);

    expect(heard.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await told(order)).toEqual([SENT, LOST]);
  });

  it('leave the shelf too when a cancellation had put them back there', async () => {
    const { variantId } = await kit.counted('Cancelled, then lost');
    const order = await kit.ordered(variantId, 2);
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    const putBack = await kit.levelOf(variantId);

    await kit.markLost(parcelId);
    await kit.consume(order);

    expect([putBack.onHand, (await kit.levelOf(variantId)).onHand]).toEqual([5, 3]);
    expect((await told(order)).at(-1)).toEqual(LOST);
    await kit.expectBooksToAgree(variantId);
  });

  it('are at the carrier again once the loss is corrected, and end as the order stands in any order of events', async () => {
    const { variantId } = await kit.counted('Not lost');
    const start = await kit.atCarrier();
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.markLost(parcelId);
    await kit.consume(order);
    await kit.correctEnd(order, 'on_the_way');
    const again = await kit.atCarrier();
    await kit.consume(order);
    const corrected = await told(order);
    await kit.markLost(parcelId);
    for (const { topic, payload } of (await kit.publishedOf(order)).reverse()) await kit.deliver(topic, payload);

    expect(again).toBe(start + 2);
    expect(corrected).toEqual([SENT, LOST, FOUND]);
    expect(await told(order)).toEqual([SENT, LOST, FOUND, LOST]);
    expect(await kit.atCarrier()).toBe(start);
    await kit.expectBooksToAgree(variantId);
  });

  it("are not business B's to hear", async () => {
    const { variantId } = await kit.counted('Lost by A');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.markLost(parcelId);
    const event = (await kit.publishedOf(order)).find(({ topic }) => topic === 'parcel.status_changed');

    const foreign = kit.deliver('parcel.status_changed', event?.payload ?? {}, kit.b());

    await expect(foreign).rejects.toMatchObject({ code: ORDER_NOT_FOUND_CODE });
    expect(await told(order)).toEqual([SENT]);
  });
});

describe('the goods of a return that never happened', { timeout: TEST_TIMEOUT_MS }, () => {
  const returned = async (name: string) => {
    const { variantId } = await kit.counted(name);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 4);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    const returnId = await kit.cameBack(order, 4, { arrived: 3, damaged: 1 });
    return { variantId, order, parcelId, returnId };
  };
  const undo = ({ order, returnId }: Awaited<ReturnType<typeof returned>>) =>
    kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
  const storedOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql(
      'SELECT id, "restockedQty", "damagedQty", "missingQty", "shelfMoved" FROM goods_back WHERE "codOrderId" = $1',
      [codOrderId],
    );

  it('go back out by exactly what it moved, once, also when they were sold meanwhile', async () => {
    const made = await returned('Never came back');
    const { variantId, order } = made;
    await kit.hearReturns(order);
    const [history, rows] = [await kit.historyOf(order), await storedOf(order)];
    const sold = await kit.sentAndHeard(variantId, 3);

    await undo(made);
    await kit.hearReversals(order);
    await kit.hearReversals(order);

    expect(await kit.levelOf(variantId)).toEqual({ onHand: -2, allocated: 0 });
    expect(await kit.damagedOf(variantId)).toBe(0);
    const after = await kit.historyOf(order);
    expect([after.slice(0, history.length), await storedOf(order)]).toEqual([history, rows]);
    expect(after.slice(history.length)).toMatchObject([
      { reason: 'return_reversed', direction: 'out', quantity: 2, unitCost: 900 },
      { reason: 'return_reversed', direction: 'out', quantity: 1 },
      { reason: 'return_reversed', direction: 'none', quantity: 1 },
    ]);
    expect(await kit.costsOf(order)).toMatchObject([{ dispatchedQty: 4, restockedQty: 0, damagedQty: 0 }]);
    expect(sold.order.codOrderId).not.toBe(order.codOrderId);
    await kit.expectBooksToAgree(variantId);
  });

  it('move nothing when the reversal is heard before the return', async () => {
    const made = await returned('Undone before it was heard');
    const before = await kit.levelOf(made.variantId);
    await undo(made);

    await kit.hearReversals(made.order);
    await kit.hearReturns(made.order);

    expect(await kit.levelOf(made.variantId)).toEqual(before);
    expect(await kit.returnMovesOf(made.order)).toEqual([]);
  });

  it('are lost whole when the parcel turns out lost', async () => {
    const made = await returned('Lost after all');
    const start = await kit.atCarrier();
    await kit.hearReturns(made.order);
    const lostAt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date());

    await kit.correctEnd(made.order, 'lost', { reason: 'Stolen', lostAt, reverseReturnIds: [made.returnId] });
    await kit.hearReversals(made.order);
    await kit.consume(made.order);

    const lost = (await told(made.order)).filter(([reason]) => String(reason).startsWith('parcel_lost'));
    const units = lost.reduce((sum, [, direction, n]) => sum + (direction === 'out' ? Number(n) : -Number(n)), 0);
    expect(units).toBe(4);
    expect(await kit.atCarrier()).toBeLessThanOrEqual(start);
    expect((await kit.levelOf(made.variantId)).onHand).toBe(1);
    await kit.expectBooksToAgree(made.variantId);
  });

  it('two returns each missing a unit: reversing one leaves the other', async () => {
    const { variantId } = await kit.counted('Two returns');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 4);
    await kit.hear(parcelId, 'delivered');
    const [first, second] = [
      await kit.cameBack(order, 2, { arrived: 1 }),
      await kit.cameBack(order, 2, { arrived: 1 }),
    ];
    await kit.hearReturns(order);
    const { storeId, codOrderId } = order;

    const recordedAt = new Date().toISOString();
    await kit.tell({ returnId: first, codOrderId, storeId, endId: null, recordedAt }, kit.a(), 'return.reversed');

    const live = await kit.sql(
      'SELECT "returnId"::text AS "returnId", "missingQty" FROM goods_back WHERE "codOrderId" = $1 AND "reversedAt" IS NULL',
      [codOrderId],
    );
    expect(live).toEqual([{ returnId: second, missingQty: 1 }]);
    expect((await kit.levelOf(variantId)).onHand).toBe(2);
    await kit.expectBooksToAgree(variantId);
  });
});
