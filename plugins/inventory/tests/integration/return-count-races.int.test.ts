import { CarrierEventsService } from '@cod/plugin-tracking';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { dispatchStockKit } from '../../../order-ops/tests/integration/dispatch-stock-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(935);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);
const { orderOfOneUnitOf } = dispatchStockKit(suite, orders, goods.port);

const LOCK_STOCK_SQL = 'SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE';
const LOCK_ORDER_SQL = 'SELECT id FROM "order" WHERE id = $1 FOR UPDATE';

const outcomesOf = (handled: readonly PromiseSettledResult<unknown>[]) =>
  handled.map((side) => (side.status === 'fulfilled' ? 'done' : (side.reason as unknown)));

describe('a return processed at the same moment', { timeout: TEST_TIMEOUT_MS }, () => {
  const openReturn = async (title: string, isDispatchHeard = true) => {
    const { variantId, itemId } = await kit.counted(title);
    const { order, parcelId } = await (isDispatchHeard ? kit.sentAndHeard : kit.sent)(variantId, 2);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    const returnId = await kit.opened(order, 2);
    return { variantId, itemId, order, returnId, process: () => kit.askToProcess(order, returnId, { arrived: 2 }) };
  };
  const statusesOf = (handled: readonly PromiseSettledResult<{ readonly status: number }>[]) =>
    handled.map((side) => (side.status === 'fulfilled' ? side.value.status : (side.reason as unknown)));

  it('by two members moves its units once', async () => {
    const { variantId, order, process } = await openReturn('Processed twice at once');

    const handled = await kit.whileHeld(LOCK_ORDER_SQL, order.orderId, [process, process]);

    expect(statusesOf(handled).sort()).toEqual([200, 409]);
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 2]]);
    expect(await kit.goodsBackOf(order)).toHaveLength(1);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the return', ['return', 'dispatch']],
    ['the dispatch', ['dispatch', 'return']],
  ] as const)('as its dispatch is heard: each counts once, %s first', async (first, turns) => {
    const { variantId, order, process } = await openReturn(`Processed as its dispatch is heard, ${first}`, false);
    const dispatch = (await kit.publishedOf(order)).find(({ topic }) => topic === 'order.dispatched');
    if (dispatch === undefined) throw new Error('no order.dispatched');
    const sides = {
      return: (): Promise<unknown> => process(),
      dispatch: (): Promise<unknown> => kit.deliver(dispatch.topic, dispatch.payload),
    };

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );

    expect(outcomesOf(handled)).toEqual(['done', 'done']);
    expect((await kit.historyOf(order)).map(({ reason, quantity }) => [reason, quantity])).toEqual([
      ['order_dispatched', 2],
      ['return_restocked', 2],
    ]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['before', ['count', 'process']],
    ['after', ['process', 'count']],
  ] as const)('its product is counted %s it: the shelf is right', async (when, turns) => {
    const { variantId, itemId, order, process } = await openReturn(`Counted ${when} its return`);
    const sides = { process, count: () => stock.adjust(itemId, { delta: 0, reason: 'stock_count' }) };

    const handled = await kit.whileHeld(
      LOCK_STOCK_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(order);

    expect(statusesOf(handled)).toEqual([200, 200]);
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 2]]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['before it: the count stays', ['count', 'undo'], 5],
    ['after it: the units are gone', ['undo', 'count'], 3],
  ] as const)('its product is counted as it is undone, %s', async (when, turns, onHand) => {
    const { variantId, itemId, order, returnId, process } = await openReturn(`Undone, counted ${when}`);
    await process();
    const sides = {
      undo: () => kit.askToCorrect(order, 'on_the_way', { reverseReturnIds: [returnId] }),
      count: () => stock.adjust(itemId, { delta: 0, reason: 'stock_count' }),
    };

    const handled = await kit.whileHeld(
      LOCK_STOCK_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(order);

    expect(statusesOf(handled)).toEqual(turns.map((turn) => (turn === 'undo' ? 201 : 200)));
    expect(await kit.levelOf(variantId)).toEqual({ onHand, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe("an exchange's return undone as the carrier reports both parcels", { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the report', ['report', 'undo']],
    ['the correction', ['undo', 'report']],
  ] as const)('finishes without a deadlock, %s first', async (first, turns) => {
    const { variantId } = await kit.counted(`Exchanged and reported, ${first}`);
    const chosen = await kit.counted(`Chosen and reported, ${first}`);
    const original = await kit.sentAndHeard(variantId, 2);
    await kit.hear(original.parcelId, 'delivered');
    const exchange = await kit.ordered(chosen.variantId, 1);
    const returnId = await kit.plannedFor(original.order, exchange, 2);
    const exchangeParcelId = await kit.handed(exchange);
    await kit.hear(exchangeParcelId, 'delivered', { source: 'staff', actorId: 1 });
    await kit.process(original.order, returnId, { arrived: 2 });
    const parcels = await kit.sql<{ trackingNumber: string; accountId: string }>(
      'SELECT "trackingNumber", "carrierAccountId"::text AS "accountId" FROM parcel WHERE id = ANY($1)',
      [[original.parcelId, exchangeParcelId]],
    );
    const occurredAt = new Date().toISOString();
    const events = parcels.map(({ trackingNumber }) => ({
      ...{ trackingNumber, eventKey: `moving-${trackingNumber}`, occurredAt },
      ...{ status: 'in-transit' as const, rawStatus: 'Moving' },
    }));
    const scope = await dispatching.api().scopeOf(kit.a());
    const sides = {
      report: (): Promise<unknown> =>
        suite.app.get(CarrierEventsService).apply(scope, parcels[0]?.accountId ?? '', events),
      undo: (): Promise<unknown> => kit.correctEnd(exchange, 'on_the_way', { reverseReturnIds: [returnId] }),
    };

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      original.order.orderId,
      turns.map((turn) => sides[turn]),
    );

    expect(outcomesOf(handled)).toEqual(['done', 'done']);
    expect((await kit.levelOf(variantId)).onHand).toBe(3);
    await kit.expectBooksToAgree(variantId);
  });
});

describe('two returns of different products undone by one correction', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the dispatch', ['dispatch', 'undo'], '0550000803'],
    ['the correction', ['undo', 'dispatch'], '0550000804'],
  ] as const)('and a dispatch of both products finish without a deadlock, %s first', async (first, turns, phone) => {
    const lower = await kit.counted(`Sent first, both undone, ${first}`);
    const higher = await kit.counted(`Chosen instead, both undone, ${first}`);
    const original = await kit.sentAndHeard(lower.variantId, 2);
    await kit.hear(original.parcelId, 'delivered');
    const exchange = await kit.ordered(higher.variantId, 1);
    const ofOriginal = await kit.plannedFor(original.order, exchange, 2);
    await kit.hear(await kit.handed(exchange), 'delivered', { source: 'staff', actorId: 1 });
    await kit.process(original.order, ofOriginal, { arrived: 2 });
    const ofExchange = await kit.cameBack(exchange, 1, { arrived: 1 });
    const ofBoth = await orderOfOneUnitOf([lower.variantId, higher.variantId], phone);
    const sides = {
      undo: (): Promise<unknown> =>
        kit.correctEnd(exchange, 'on_the_way', { reverseReturnIds: [ofExchange, ofOriginal] }),
      dispatch: (): Promise<unknown> => kit.port.opened(kit.a(), ofBoth),
    };

    const handled = await kit.whileHeld(
      LOCK_STOCK_SQL,
      lower.variantId,
      turns.map((turn) => sides[turn]),
    );

    expect(outcomesOf(handled)).toEqual(['done', 'done']);
    expect((await kit.levelOf(lower.variantId)).onHand).toBe(2);
    expect((await kit.levelOf(higher.variantId)).onHand).toBe(3);
  });
});
