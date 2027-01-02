import { CARRIER_SILENCE_DAYS } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { correctEndKit } from '../../../tracking/tests/integration/correct-end-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit } from './exchange-kit';
import { foundExchangeKit } from './found-exchange-kit';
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
const { correct, silentFor } = correctEndKit(suite, dispatching);
const { foundFor, heardTwice } = foundExchangeKit(suite, dispatching, kit);

describe('an exchange whose delivery is corrected', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const currentOf = async (order: ConfirmedOrder) => (await kit.orderRowOf(order))['exchangeSiblingOrderId'];

  it('is named by its original again when it travels, after an order made for its found parcel failed', async () => {
    const original = await kit.aDelivered(2);
    const { codOrderId } = original;
    const order = await kit.exchange(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    await kit.confirm(order);
    const came = { ...(await kit.goodsOf(codOrderId)), totalQuantity: 1, damageQuantity: 0 };
    const again = { order, parcelId: '' };
    const found = await foundFor(order, async () => {
      again.parcelId = await kit.dispatched(order);
      await heardTwice({ ...order, parcelId: again.parcelId }, 'delivered');
      await kit.api().asOwner(suite.fixtures.a);
      expect((await kit.processReturn(order.codOrderId, { products: [came] })).status).toBe(200);
    });
    await heardTwice(found, 'returned');
    await kit.api().asOwner(suite.fixtures.a);
    const before = await currentOf(original);
    const [processed] = await kit.returnsOf(codOrderId);

    await silentFor(again, CARRIER_SILENCE_DAYS.max);
    const undone = { reason: 'The buyer never got it', reverseReturnIds: [processed?.id] };
    const corrected = await correct(again, 'on_the_way', undone);

    expect(corrected.status, corrected.text).toBe(201);
    expect(before).toBe(found.codOrderId);
    expect(await currentOf(original)).toBe(order.codOrderId);
    expect(await kit.statesOf(original)).toEqual([
      ['exchange', 'reversed', 1],
      ['exchange', 'void', 1],
      ['exchange', 'planned', 1],
    ]);
  });
});
