import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(1011);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };

describe('a return of an order that did not follow its parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  it('cancelled before the carrier turned out to have the goods: units Vendure put back are not given back twice', async () => {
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
    const figures = { restockedQty: 1, damagedQty: 1, missingQty: 0, isMissing: false };
    expect(await kit.goodsBackOf(order)).toEqual([{ returnId, ...figures, shelfMoved: -1, damagedMoved: 1 }]);
    expect(await kit.goodsOutOf(order)).toMatchObject({ outQty: 0, unitCost: 900, parcelId });
    await kit.expectBooksToAgree(variantId);
  });

  it('edited to another product meanwhile: what the return moved and what is missing are kept', async () => {
    const [{ variantId }, other] = [await kit.counted('Sent first'), await kit.counted('Edited to')];
    const order = await kit.ordered(variantId, 2);
    const editedAndUnconfirmed = async ({ codOrderId, orderId }: ConfirmedOrder): Promise<void> => {
      const body = await orders.bodyOf(codOrderId, [{ variantId: other.variantId, quantity: 2 }]);
      const { answer } = await orders.editAtPreview(codOrderId, body);
      expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(300);
      await orders.move(kit.storeOf(kit.a()), orderId, 'Pending');
    };
    const { parcelId } = await kit.takenOver(editedAndUnconfirmed, order);
    await kit.hear(parcelId, 'returned');
    const returnId = await kit.cameBack(order, 2, { arrived: 1 });

    await kit.hearReturns(order);
    await kit.hearReturns(order);

    const figures = { restockedQty: 1, damagedQty: 0, missingQty: 1, isMissing: true };
    expect(await kit.goodsBackOf(order)).toEqual([{ returnId, ...figures, shelfMoved: 1, damagedMoved: 0 }]);
    const sent = await kit.goodsOutOf(order);
    expect(String(sent?.['variantId'])).toBe(other.variantId);
    expect(sent).toMatchObject({ outQty: 0, isCounted: false, unitCost: null });
    expect((await kit.levelOf(other.variantId)).onHand).toBe(6);
    await kit.expectBooksToAgree(other.variantId);
  });

  it('marked delivered by hand while the carrier answered: it is Returned with its parcel, and counts once', async () => {
    const { variantId } = await kit.counted('Delivered by hand, then back');
    const order = await kit.ordered(variantId, 2);
    const parcelId = await kit.handed(order, async (_input, make) => {
      await kit.moveFulfilment(order, 'Delivered');
      return make();
    });
    await kit.consume(order);
    const whileAway = { row: await dispatching.orderRowOf(order), level: await kit.levelOf(variantId) };
    await kit.hear(parcelId, 'returned');
    await kit.cameBack(order, 2, { arrived: 2 });

    await kit.hearReturns(order);
    await kit.hearReturns(order);

    expect(whileAway).toMatchObject({ row: { status: 'Confirmed' }, level: { onHand: 3, allocated: 0 } });
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Returned' });
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 2]]);
    expect(await kit.goodsBackOf(order)).toHaveLength(1);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});
