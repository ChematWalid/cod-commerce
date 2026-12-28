import { ORDER_NOT_FOUND_CODE, RETURN_KINDS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1012);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);

const back = (returnId: string, restockedQty: number, damagedQty = 0, missingQty = 0) => ({
  ...{ returnId, restockedQty, damagedQty, missingQty },
  isMissing: missingQty > 0,
  shelfMoved: restockedQty,
  damagedMoved: damagedQty,
});
const unmoved = { shelfMoved: 0, damagedMoved: 0 };

describe('returned goods go back to stock', { timeout: TEST_TIMEOUT_MS }, () => {
  it('restock 2, damaged 1, missing 1: shelf +2, damaged +1, 1 still at the carrier, three movements', async () => {
    const { variantId, itemId } = await kit.counted('Three ways');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 4);
    await stock.edit(itemId, { price: 1_500 });
    await kit.hear(parcelId, 'returned');
    const away = await kit.atCarrier();
    const returnId = await kit.cameBack(order, 4, { arrived: 3, damaged: 1 });

    await kit.hearReturns(order);
    await kit.hearReturns(order);

    expect((await kit.historyOf(order)).slice(1)).toEqual([
      { reason: 'return_restocked', direction: 'in', quantity: 2, unitCost: 900, parcelId },
      { reason: 'return_damaged', direction: 'in', quantity: 1, unitCost: 900, parcelId },
      { reason: 'return_missing', direction: 'none', quantity: 1, unitCost: 900, parcelId },
    ]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect([await kit.damagedOf(variantId), await kit.atCarrier()]).toEqual([1, away - 3]);
    expect(await kit.goodsBackOf(order)).toEqual([back(returnId, 2, 1, 1)]);
    const events = (await stock.eventsOf(variantId)).filter((reason) => reason.startsWith('return_'));
    expect(events).toEqual(['return_restocked', 'return_damaged', 'return_missing']);
    await kit.expectBooksToAgree(variantId);
  });

  it('two returns of one order both count, and each keeps its own missing units', async () => {
    const { variantId } = await kit.counted('Returned twice');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 4);
    await kit.hear(parcelId, 'delivered');

    const first = await kit.cameBack(order, 2, { arrived: 1 });
    await kit.hearReturns(order);
    const second = await kit.cameBack(order, 2, { arrived: 1, damaged: 1 });
    await kit.hearReturns(order);

    expect(await kit.goodsBackOf(order)).toEqual([back(first, 1, 0, 1), back(second, 0, 1, 1)]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 2, allocated: 0 });
    expect(await kit.damagedOf(variantId)).toBe(1);
    await kit.expectBooksToAgree(variantId);
  });

  it("an exchange brings back only the chosen goods, on the original order's row, and sends its own", async () => {
    const [{ variantId }, chosen] = [await kit.counted('Exchanged'), await kit.counted('Taken instead')];
    const original = await kit.sentAndHeard(variantId, 3);
    await kit.hear(original.parcelId, 'delivered');
    const exchange = await kit.ordered(chosen.variantId, 1);
    const returnId = await kit.plannedFor(original.order, exchange, 1);
    const exchangeParcelId = await kit.handed(exchange);
    await kit.consume(exchange);
    await kit.hear(exchangeParcelId, 'delivered');
    await kit.process(original.order, returnId, { arrived: 1 });

    await kit.hearReturns(original.order);

    expect(await kit.goodsBackOf(original.order)).toEqual([back(returnId, 1)]);
    expect(await kit.goodsBackOf(exchange)).toEqual([]);
    expect((await kit.historyOf(original.order)).at(-1)).toMatchObject({
      reason: 'return_restocked',
      quantity: 1,
      parcelId: exchangeParcelId,
    });
    expect(await kit.historyOf(exchange)).toMatchObject([{ reason: 'order_dispatched', quantity: 1 }]);
    expect((await kit.levelOf(variantId)).onHand).toBe(3);
    expect((await kit.levelOf(chosen.variantId)).onHand).toBe(4);
    await kit.expectBooksToAgree(variantId);
    await kit.expectBooksToAgree(chosen.variantId);
  });

  it.each(RETURN_KINDS)('part of a line comes back with a parcel, whatever the kind of return: %s', async (kind) => {
    const { variantId } = await kit.counted(`Part of a line, ${kind}`);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 3);
    await kit.hear(parcelId, 'delivered');
    const returnId = await kit.cameBack(order, 1, { arrived: 1 });

    for (const told of await kit.toldOf(order)) await kit.tell({ ...told, kind, parcelId });

    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 1]]);
    expect(await kit.goodsBackOf(order)).toEqual([back(returnId, 1)]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('goods brought back without a parcel: a unit that did not arrive is not at a carrier', async () => {
    const { variantId } = await kit.counted('Brought to the shop');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'delivered');
    const away = await kit.atCarrier();
    const returnId = await kit.cameBack(order, 2, { arrived: 1 });

    await kit.hearReturns(order);

    expect(await kit.goodsBackOf(order)).toEqual([back(returnId, 1, 0, 1)]);
    expect((await kit.historyOf(order)).at(-1)).toMatchObject({ reason: 'return_missing', parcelId: null });
    expect(await kit.atCarrier()).toBe(away);
    await kit.expectBooksToAgree(variantId);
  });

  it('a return heard before its dispatch still finds the goods that left, at their price', async () => {
    const { variantId } = await kit.counted('Heard first');
    const { order, parcelId } = await kit.sent(variantId, 2);
    await kit.hear(parcelId, 'returned');
    const returnId = await kit.cameBack(order, 2, { arrived: 2 });

    await kit.hearReturns(order);
    await kit.consume(order);

    expect(await kit.historyOf(order)).toEqual([
      { reason: 'order_dispatched', direction: 'out', quantity: 2, unitCost: 900, parcelId },
      { reason: 'return_restocked', direction: 'in', quantity: 2, unitCost: 900, parcelId },
    ]);
    expect(await kit.goodsBackOf(order)).toEqual([back(returnId, 2)]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('goods Vendure already put back are not given back twice: cancelled before the carrier turned out to have them', async () => {
    const { variantId } = await kit.counted('Found at the carrier');
    const order = await kit.ordered(variantId, 2);
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    const whileAway = await kit.levelOf(variantId);
    await kit.hear(parcelId, 'returned');
    const returnId = await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });

    await kit.hearReturns(order);
    await kit.consume(order);

    expect(whileAway).toEqual({ onHand: 5, allocated: 0 });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 4, allocated: 0 });
    expect(await kit.damagedOf(variantId)).toBe(1);
    expect(await kit.returnMovesOf(order)).toEqual([
      ['return_restocked', 'out', 1],
      ['return_damaged', 'in', 1],
    ]);
    expect(await kit.goodsBackOf(order)).toEqual([{ ...back(returnId, 1, 1), shelfMoved: -1 }]);
    expect(await kit.goodsOutOf(order)).toMatchObject({ outQty: 0, unitCost: 900, parcelId });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('a fulfilment whose goods are still in the truck', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is not cancelled, so the shelf shows what a recount finds and the return ends it right', async () => {
    const { variantId } = await kit.counted('Cancelled in the truck');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);

    await expect(kit.cancelFulfilment(order)).rejects.toThrow('order-ops.parcel-live');
    await kit.consume(order);
    const whileAway = await kit.levelOf(variantId);
    await kit.hear(parcelId, 'returned');
    await kit.cameBack(order, 2, { arrived: 2 });
    await kit.hearReturns(order);

    expect(whileAway).toEqual({ onHand: 3, allocated: 0 });
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 2]]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('a fulfilment cancelled after its goods arrived', { timeout: TEST_TIMEOUT_MS }, () => {
  it("is refused in Vendure's admin, and the shelf, damaged, history and goods back stay", async () => {
    const { variantId } = await kit.counted('Cancelled after its return');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'returned');
    await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });
    await kit.hearReturns(order);
    const stockNow = async () => ({
      level: await kit.levelOf(variantId),
      damaged: await kit.damagedOf(variantId),
      history: await kit.historyOf(order),
      back: await kit.goodsBackOf(order),
      moves: await kit.movesOf(order),
    });
    const before = await stockNow();

    await expect(kit.cancelFulfilment(order)).rejects.toThrow('order-ops.goods-arrived');
    await kit.consume(order);

    expect(await stockNow()).toEqual(before);
    expect(before).toMatchObject({ level: { onHand: 4, allocated: 0 }, damaged: 1 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('returned goods that are not counted', { timeout: TEST_TIMEOUT_MS }, () => {
  const returned = async (order: ConfirmedOrder, parcelId: string): Promise<string> => {
    await kit.hear(parcelId, 'returned');
    return kit.cameBack(order, 2, { arrived: 2, damaged: 1 });
  };

  it('create no stock and no history, and keep their figures', async () => {
    const variantId = await kit.aProduct('Never counted, returned');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    const before = await kit.levelOf(variantId);
    const returnId = await returned(order, parcelId);

    await kit.hearReturns(order);

    expect(await kit.goodsBackOf(order)).toEqual([{ ...back(returnId, 1, 1), ...unmoved }]);
    expect([await kit.levelOf(variantId), await kit.damagedOf(variantId)]).toEqual([before, undefined]);
    expect([await kit.historyOf(order), await stock.eventsOf(variantId)]).toEqual([[], []]);
  });

  it('change nothing on a variant whose counting stopped', async () => {
    const { variantId, itemId } = await kit.counted('Stopped, then returned');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await stock.stop(itemId);
    const before = await kit.levelOf(variantId);
    const returnId = await returned(order, parcelId);

    await kit.hearReturns(order);

    expect(await kit.goodsBackOf(order)).toEqual([{ ...back(returnId, 1, 1), ...unmoved }]);
    expect([await kit.levelOf(variantId), await kit.damagedOf(variantId)]).toEqual([before, 0]);
    expect(await kit.returnMovesOf(order)).toEqual([]);
  });

  it('go to the shelf when counting began after their parcel left', async () => {
    const variantId = await kit.aProduct('Counted after it left');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await stock.counted({ variantId, quantity: 5, price: 900 });
    await returned(order, parcelId);

    await kit.hearReturns(order);

    expect(await kit.levelOf(variantId)).toEqual({ onHand: 6, allocated: 0 });
    expect(await kit.damagedOf(variantId)).toBe(1);
    expect(await kit.historyOf(order)).toMatchObject([
      { reason: 'return_restocked', quantity: 1, unitCost: null },
      { reason: 'return_damaged', quantity: 1, unitCost: null },
    ]);
    await kit.expectBooksToAgree(variantId);
  });
});

describe('returns of two businesses', { timeout: TEST_TIMEOUT_MS }, () => {
  const TABLES = ['inventory_item', 'inventory_movement', 'goods_out', 'goods_back', 'inventory_event_key'];
  const stockOfB = async () => {
    const { businessId } = kit.b();
    const rows = [];
    for (const table of TABLES) {
      rows.push(await kit.sql(`SELECT * FROM ${table} WHERE "businessId" = $1 ORDER BY id`, [businessId]));
    }
    return { rows, level: await kit.levelOf(orders.variantOf(kit.storeOf(kit.b()))) };
  };

  it("a return of business A changes A's stock only, and nothing when B is told of it", async () => {
    const { variantId } = await kit.counted('Returned to business A');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'returned');
    await kit.cameBack(order, 2, { arrived: 2 });
    const before = await stockOfB();

    await expect(kit.hearReturns(order, kit.b())).rejects.toMatchObject({ code: ORDER_NOT_FOUND_CODE });
    const untold = await kit.levelOf(variantId);
    await kit.hearReturns(order);

    expect([untold.onHand, (await kit.levelOf(variantId)).onHand]).toEqual([3, 5]);
    expect(await stockOfB()).toEqual(before);
  });
});
