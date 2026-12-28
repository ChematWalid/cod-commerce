import type { StoreFixture } from '@cod/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { fixedLinesKit } from '../../../order-ops/tests/integration/fixed-lines-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { consumerKit } from './consumer-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1001);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = { ...dispatching, ...returnsKit(suite, dispatching) };
const { takenOver } = takeoverKit(suite, dispatching);
// Held: the real one opens a return of a parcel that came back too, sometimes before the test does.
consumerKit(suite, dispatching);
const { placeFor, discounted, goodsOf, editNote, attemptsOf, gqlAttemptsOf, merge } = fixedLinesKit(suite, orders);

const ORDER_NOT_EDITABLE = 'order-ops.order-not-editable';
const REFUSED = [409, ORDER_NOT_EDITABLE];
const DELIVERED = `status = 'Delivered', "dispatchedAt" = now(), "deliveredAt" = now()`;
let phones = 0;
const aPhone = (): string => `05558800${String((phones += 1)).padStart(2, '0')}`;

/** What brings a return of the order's one line to each state. */
const STATES: Readonly<Record<string, (order: ConfirmedOrder, itemId: string) => Promise<unknown>>> = {
  open: ({ codOrderId }, itemId) => kit.opened(codOrderId, { itemId, quantity: 1 }),
  processed: async ({ codOrderId }, itemId) => kit.process(await kit.opened(codOrderId, { itemId, quantity: 1 })),
  void: async ({ codOrderId }, itemId) => kit.cancel(await kit.opened(codOrderId, { itemId, quantity: 1 })),
  planned: async (order, itemId) => {
    await kit.exchanged(order, [{ itemId, quantity: 1 }]);
    await kit.api().asOwner(suite.fixtures.a);
  },
};

describe('the lines a return counts by (P5.S3, R15)', { timeout: TEST_TIMEOUT_MS }, () => {
  const store = (): StoreFixture => suite.fixtures.a.stores[0];
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  /** A buyer's order of two units with a manual discount, given to them. */
  const deliveredOrder = async () => {
    const order = { ...(await discounted(await placeFor(aPhone(), 2))), storeId: store().id };
    await kit.set(order.codOrderId, DELIVERED);
    return order;
  };

  // A merge of a delivered order is refused as not pending first: the last test here proves its own guard.
  it.each(Object.entries(STATES))('never change while a return is %s, over REST or GraphQL', async (state, bring) => {
    // Arrange
    const order = await deliveredOrder();
    const { codOrderId } = order;
    await bring(order, await kit.lineOf(codOrderId));
    const before = { goods: await goodsOf(codOrderId), left: await kit.leftOf(codOrderId) };
    const returns = await kit.returnsOf(codOrderId);

    // Act
    const attempts = Object.entries(await attemptsOf(order));
    const mutations = Object.values(await gqlAttemptsOf(order));
    const noted = await editNote(codOrderId, 'Called about the return');

    // Assert
    expect(returns).toMatchObject([{ state }]);
    expect(attempts).toEqual(attempts.map(([name]) => [name, REFUSED]));
    expect(mutations).toEqual(mutations.map(() => ORDER_NOT_EDITABLE));
    expect(noted).toEqual([200, undefined]);
    expect(await orders.rowOf(codOrderId)).toMatchObject({ buyerNote: 'Called about the return' });
    expect({ goods: await goodsOf(codOrderId), left: await kit.leftOf(codOrderId) }).toEqual(before);
  });

  it('stay for an order still open whose parcel came back, with nothing opened for it', async () => {
    // Arrange: the order never followed its parcel, so its status alone would let every edit through.
    const { order, parcelId } = await takenOver(({ orderId }) => orders.move(store(), orderId, 'Pending'));
    const { codOrderId } = order;
    await orders.move(store(), order.orderId, 'Confirmed');
    const heard = await kit.hear(parcelId, 'returned');
    await kit.api().asOwner(suite.fixtures.a);
    await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });
    const before = { goods: await goodsOf(codOrderId), left: await kit.leftOf(codOrderId) };

    // Act
    const attempts = Object.entries(await attemptsOf({ ...order, discountId: '1' }));
    const mutations = Object.values(await gqlAttemptsOf({ ...order, discountId: '1' }));
    const confirmed = await kit.orderRowOf(order);
    await orders.move(store(), order.orderId, 'Pending');
    const twin = await placeFor(String(confirmed['phoneE164']));
    const merges = [await merge(codOrderId), await merge(twin.codOrderId)];

    // Assert
    expect(heard).toBe('applied');
    expect(confirmed).toMatchObject({ status: 'Confirmed', returnedAt: expect.any(Date) as Date });
    expect(attempts).toEqual(attempts.map(([name]) => [name, REFUSED]));
    expect(mutations).toEqual(mutations.map(() => ORDER_NOT_EDITABLE));
    expect(merges).toEqual([REFUSED, REFUSED]);
    expect({ goods: await goodsOf(codOrderId), left: await kit.leftOf(codOrderId) }).toEqual(before);
    expect(await orders.rowOf(codOrderId)).toMatchObject({ status: 'Pending' });
    expect(await orders.rowOf(twin.codOrderId)).toMatchObject({ status: 'Pending' });
  });
});
