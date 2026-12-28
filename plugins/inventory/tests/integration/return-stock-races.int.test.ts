import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(1013);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };

const LOCK_ORDER_SQL = 'SELECT id FROM "order" WHERE id = $1 FOR UPDATE';

describe('a return heard by two at once', { timeout: TEST_TIMEOUT_MS }, () => {
  const aReturn = async (title: string, isDispatchHeard: boolean) => {
    const { variantId } = await kit.counted(title);
    const { order, parcelId } = await (isDispatchHeard ? kit.sentAndHeard : kit.sent)(variantId, 2);
    await kit.hear(parcelId, 'returned');
    await kit.cameBack(order, 2, { arrived: 2 });
    const [told] = await kit.toldOf(order);
    if (told === undefined) throw new Error('no return.processed');
    return { variantId, order, tellReturn: () => kit.tell(told) };
  };

  it('counts once', async () => {
    const { variantId, order, tellReturn } = await aReturn('Told twice at once', true);

    const handled = await kit.whileHeld(LOCK_ORDER_SQL, order.orderId, [tellReturn, tellReturn]);

    expect(handled.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 2]]);
    expect(await kit.goodsBackOf(order)).toHaveLength(1);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the return', ['return', 'dispatch']],
    ['the dispatch', ['dispatch', 'return']],
  ] as const)('with its dispatch, each counts once, %s first', async (first, turns) => {
    const { variantId, order, tellReturn } = await aReturn(`Told with its dispatch, ${first}`, false);
    const dispatch = (await kit.publishedOf(order)).find(({ topic }) => topic === 'order.dispatched');
    if (dispatch === undefined) throw new Error('no order.dispatched');
    const sides = { return: tellReturn, dispatch: () => kit.deliver(dispatch.topic, dispatch.payload) };

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );

    expect(handled.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect((await kit.historyOf(order)).map(({ reason, quantity }) => [reason, quantity])).toEqual([
      ['order_dispatched', 2],
      ['return_restocked', 2],
    ]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});
