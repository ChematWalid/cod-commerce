import { StockRowLocks } from '@cod/plugin-order-intake';
import type { StockItemView } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import {
  COUNTING_QUEUE,
  ORDER_QUEUE,
  untilOneWaitsOnALock,
} from '../../../order-intake/tests/integration/deadlock-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1021);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);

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

describe('our cancel while its variant starts being counted (issue 782)', { timeout: TEST_TIMEOUT_MS }, () => {
  afterEach(() => stock.asOwnerOf(kit.a()));

  const uncountedOrderIn = async (business: BusinessFixture, title: string) => {
    await stock.asOwnerOf(business);
    const variantId = await kit.aProduct(title);
    return { variantId, order: await kit.ordered(variantId, 2, business) };
  };
  const cancel = async ({ codOrderId }: ConfirmedOrder): Promise<number> =>
    (await dispatching.api().rest('POST', `/orders/cancel/${codOrderId}`, {})).status;
  const stateOf = async ({ variantId, order }: Awaited<ReturnType<typeof uncountedOrderIn>>) => ({
    row: await dispatching.orderRowOf(order),
    movements: await dispatching.movementsOf(order),
    level: await kit.levelOf(variantId),
  });

  const businesses = [
    ['A', kit.a, kit.b],
    ['B', kit.b, kit.a],
  ] as const;

  it.each(businesses)("the count waits for business %s's cancel and holds nothing for it", async (name, own, other) => {
    const bystander = await uncountedOrderIn(other(), `Beside a cancel of ${name}`);
    const untouched = await stateOf(bystander);
    const { variantId, order } = await uncountedOrderIn(own(), `Cancelled, then counted, ${name}`);
    const locks = suite.app.get(StockRowLocks);
    const lockForOrder = locks.lockForOrder.bind(locks);
    const counting: Promise<StockItemView>[] = [];
    vi.spyOn(locks, 'lockForOrder').mockImplementationOnce(async (...units) => {
      const locked = await lockForOrder(...units);
      counting.push(stock.counted({ variantId, quantity: 5 }));
      await untilOneWaitsOnALock(suite.app, COUNTING_QUEUE);
      return locked;
    });

    const cancelled = await cancel(order);

    expect(cancelled).toBe(200);
    expect(await Promise.all(counting)).toEqual([expect.objectContaining({ onHand: 5, allocated: 0, sellable: 5 })]);
    await kit.expectBooksToAgree(variantId);
    expect(await stateOf(bystander)).toEqual(untouched);
  });

  it.each(businesses)("business %s's cancel waits for the count and gives its hold back", async (name, own, other) => {
    const bystander = await uncountedOrderIn(other(), `Beside a count of ${name}`);
    const untouched = await stateOf(bystander);
    const { variantId, order } = await uncountedOrderIn(own(), `Counted, then cancelled, ${name}`);
    const locks = suite.app.get(StockRowLocks);
    const lockForCounting = locks.lockForCounting.bind(locks);
    const cancelling: Promise<number>[] = [];
    vi.spyOn(locks, 'lockForCounting').mockImplementationOnce(async (...units) => {
      const locked = await lockForCounting(...units);
      cancelling.push(cancel(order));
      await untilOneWaitsOnALock(suite.app, ORDER_QUEUE);
      return locked;
    });

    const item = await stock.counted({ variantId, quantity: 5 });

    expect(item).toMatchObject({ onHand: 5, allocated: 2, sellable: 3 });
    expect(await Promise.all(cancelling)).toEqual([200]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
    expect(await stateOf(bystander)).toEqual(untouched);
  });
});
