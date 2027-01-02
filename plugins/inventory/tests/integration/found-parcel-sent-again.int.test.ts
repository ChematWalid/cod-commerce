import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { foundOrderKit } from './found-order-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { editedSinceKit, parcelDoubtKit } from './parcel-doubt-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(467);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const back = returnStockKit(suite, dispatching, kit);
const doubts = parcelDoubtKit(suite, dispatching, kit);
const found = foundOrderKit(dispatching, kit, doubts);
const editedSince = editedSinceKit(orders, kit, doubts);

const LOCK_ORDER_SQL = 'SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE';

const askedAgain = async (codOrderId: string): Promise<string> => {
  const agentId = await dispatching.account('finds');
  const { failures } = await dispatching.dispatch({ ids: [codOrderId], agentId, retryUnanswered: true });
  expect(failures).toEqual([]);
  return dispatching.jobs[0]?.parcelId ?? '';
};

describe('an order sent again while its first parcel was at the carrier', { timeout: TEST_TIMEOUT_MS }, () => {
  const sentTwice = async (title: string) => {
    const atStart = await back.atCarrier();
    const lost = await doubts.inDoubt(title);
    const second = await askedAgain(lost.order.codOrderId);
    await dispatching.run(second);
    await kit.consume(lost.order);
    return { ...lost, second, atStart };
  };

  it('ends as two orders, both delivered: each cash and all goods count once', async () => {
    const { order, parcelId: first, second, variantId, atStart } = await sentTwice('Sent twice');
    await doubts.nextCheck(first);
    const made = await found.onlyOwnOrderOf(order);
    await kit.consume(made);
    const onTheWay = (await back.atCarrier()) - atStart;

    for (const [one, parcelId] of [
      [order, second],
      [made, made.parcelId],
    ] as const) {
      await kit.hear(parcelId, 'delivered');
      await kit.consume(one);
      await kit.consume(one);
      const { payments, total } = await orders.vendureOf(one.orderId);
      expect(payments).toEqual([{ amount: total, state: 'Settled' }]);
      expect(await dispatching.orderRowOf(one)).toMatchObject({ status: 'Delivered' });
      expect(await kit.historyOf(one)).toMatchObject([{ reason: 'order_dispatched', quantity: 2 }]);
    }

    expect([onTheWay, (await back.atCarrier()) - atStart]).toEqual([4, 0]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 1, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('gives the found parcel an order also once the first one came back', async () => {
    const { order, parcelId, second, variantId, atStart } = await sentTwice('Came back before the find');
    await kit.hear(second, 'returned');
    await kit.consume(order);
    await back.cameBack(order, 2, { arrived: 2 });
    const { lines } = await orders.vendureOf(order.orderId);

    await doubts.nextCheck(parcelId);
    const made = await found.onlyOwnOrderOf(order);
    await kit.consume(made);

    expect(lines).toEqual([{ variantId, quantity: 2 }]);
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Returned' });
    expect(await found.linesOf(made)).toMatchObject([{ variantId, quantity: 2 }]);
    expect((await back.atCarrier()) - atStart).toBe(2);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('a click while the first order is sent anew', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the click', ['click', 'send']],
    ['the new parcel', ['send', 'click']],
  ] as const)('leaves one order per parcel, %s first', async (first, turns) => {
    const { order, parcelId, variantId, editedTo } = await editedSince(`Sent anew, ${first}`);
    await doubts.takeOver();
    const second = await askedAgain(order.codOrderId);
    const sides = {
      click: async (): Promise<unknown> => (await found.makeFor(order, parcelId)).status,
      send: (): Promise<unknown> => dispatching.run(second),
    };

    await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );
    if ((await found.ownOrdersOf(order)).length === 0) await found.makeFor(order, parcelId);
    for (const one of [order, await found.onlyOwnOrderOf(order)]) await kit.consume(one);

    expect(await dispatching.rowOf(second)).toMatchObject({ state: 'dispatched' });
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Shipped' });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect(await kit.levelOf(editedTo)).toEqual({ onHand: 4, allocated: 0 });
    for (const id of [variantId, editedTo]) await kit.expectBooksToAgree(id);
  });
});
