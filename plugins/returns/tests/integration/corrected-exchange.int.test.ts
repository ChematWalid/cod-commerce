import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { correctEndKit } from '../../../tracking/tests/integration/correct-end-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit } from './exchange-kit';
import { processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(476);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching), ...processKit(dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};
const { correct } = correctEndKit(suite, dispatching);

describe('an exchange whose delivery is corrected', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const exchangedOne = async ({ codOrderId }: ConfirmedOrder, end: 'delivered' | 'returned') => {
    const order = await kit.exchange(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    const parcelId = await kit.sent(order);
    await kit.hear(parcelId, end);
    await kit.consume(order.codOrderId);
    await kit.api().asOwner(suite.fixtures.a);
    return { order, parcelId };
  };
  const currentOf = async (order: ConfirmedOrder) => (await kit.orderRowOf(order))['exchangeSiblingOrderId'];

  it('is named by its original again when it travels, after a second exchange that failed', async () => {
    const original = await kit.aDelivered(2);
    const first = await exchangedOne(original, 'delivered');
    const [open] = await kit.returnsOf(original.codOrderId);
    const returnId = open?.id ?? '';
    const goods = await kit.goodsOf(original.codOrderId);
    const came = { ...goods, totalQuantity: 1, damageQuantity: 0 };
    expect((await kit.processReturn(first.order.codOrderId, { products: [came] })).status).toBe(200);
    const second = await exchangedOne(original, 'returned');
    const before = await currentOf(original);

    const corrected = await correct(first, 'on_the_way', { reverseReturnIds: [returnId] });

    expect(corrected.status, corrected.text).toBe(201);
    expect(before).toBe(second.order.codOrderId);
    expect(await currentOf(original)).toBe(first.order.codOrderId);
    expect(await kit.statesOf(original)).toEqual([
      ['exchange', 'reversed', 1],
      ['exchange', 'void', 1],
      ['exchange', 'planned', 1],
    ]);
  });
});
