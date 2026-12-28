import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(1021);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);

const LOCK_ORDER_SQL = 'SELECT id FROM "order" WHERE id = $1 FOR UPDATE';
const LOCK_PARCEL_SQL = 'SELECT id FROM parcel WHERE id = $1 FOR UPDATE';

describe('two at once on one order', { timeout: TEST_TIMEOUT_MS }, () => {
  it('both events of one dispatch write one movement', async () => {
    const { variantId } = await kit.counted('Both events at once');
    const order = await kit.ordered(variantId);
    await kit.handed(order);
    const events = await kit.publishedOf(order);

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      events.map(
        ({ topic, payload }) =>
          () =>
            kit.deliver(topic, payload),
      ),
    );

    expect(handled.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await kit.historyOf(order)).toHaveLength(1);
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the event', ['event', 'end']],
    ['the end', ['end', 'event']],
  ] as const)("a dispatch event and the parcel's end finish without a deadlock, %s first", async (first, turns) => {
    const { variantId } = await kit.counted(`Ends while handled, ${first}`);
    const order = await kit.ordered(variantId);
    const parcelId = await kit.handed(order);
    const event = (await kit.publishedOf(order)).find(({ topic }) => topic === 'order.dispatched');
    if (event === undefined) throw new Error('no order.dispatched');
    const sides = {
      event: (): Promise<unknown> => kit.deliver(event.topic, event.payload),
      end: (): Promise<unknown> => kit.hear(parcelId, 'delivered'),
    };

    const finished = await kit.whileHeld(
      LOCK_PARCEL_SQL,
      parcelId,
      turns.map((turn) => sides[turn]),
    );

    expect(finished.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Delivered' });
    expect(await kit.historyOf(order)).toHaveLength(1);
    await kit.expectBooksToAgree(variantId);
  });
});
