import { describe, expect, it } from 'vitest';
import { refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { dispatchStockKit } from '../../../order-ops/tests/integration/dispatch-stock-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(1013);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };

const { orderOfOneUnitOf } = dispatchStockKit(suite, orders, goods.port);

const LOCK_STOCK_SQL = 'SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE';
const LOCK_ORDER_SQL = 'SELECT o.id FROM "order" o JOIN cod_order c ON c."orderId" = o.id WHERE o.id = $1 FOR UPDATE';
const [ARRIVED, LIVE, CHANGED] = ['goods-arrived', 'parcel-live', 'shipment-changed'].map(
  (name) => `order-ops.${name}`,
);

const refusalsOf = (handled: readonly PromiseSettledResult<unknown>[]) =>
  handled.map((side) => {
    if (side.status === 'fulfilled') return 'done';
    const { message } = side.reason as Error;
    return message.startsWith('{') ? (JSON.parse(message) as { transitionError?: string }).transitionError : message;
  });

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

    expect(refusalsOf(handled)).toEqual(['done', 'done']);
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

    expect(refusalsOf(handled)).toEqual(['done', 'done']);
    expect((await kit.historyOf(order)).map(({ reason, quantity }) => [reason, quantity])).toEqual([
      ['order_dispatched', 2],
      ['return_restocked', 2],
    ]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('a return of an order edited to another product', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the return', ['return', 'dispatch'], '0550000801'],
    ['the dispatch', ['dispatch', 'return'], '0550000802'],
  ] as const)('and a dispatch of both products finish without a deadlock, %s first', async (first, turns, phone) => {
    const returned = await kit.counted(`Edited to, ${first}`);
    const sold = await kit.counted(`Sold first, ${first}`);
    const order = await kit.ordered(sold.variantId, 2);
    const { parcelId } = await kit.takenOver((lost) => kit.editedAndUnconfirmed(lost, returned.variantId), order);
    await kit.hear(parcelId, 'returned');
    await kit.cameBack(order, 2, { arrived: 2 });
    const ofBoth = await orderOfOneUnitOf([returned.variantId, sold.variantId], phone);
    const sides = {
      return: (): Promise<unknown> => kit.hearReturns(order),
      dispatch: (): Promise<unknown> => kit.port.opened(kit.a(), ofBoth),
    };

    const handled = await kit.whileHeld(
      LOCK_STOCK_SQL,
      returned.variantId,
      turns.map((turn) => sides[turn]),
    );

    expect(refusalsOf(handled)).toEqual(['done', 'done']);
    expect((await kit.levelOf(returned.variantId)).onHand).toBe(6);
    expect((await kit.levelOf(sold.variantId)).onHand).toBe(4);
  });
});

describe("a fulfilment cancelled in Vendure's admin at the same moment", { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the return', ['process', 'cancel']],
    ['the cancel', ['cancel', 'process']],
  ] as const)('as its return is processed: the units come back once, %s first', async (first, turns) => {
    const { variantId } = await kit.counted(`Cancelled while processed, ${first}`);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'returned');
    const returnId = await kit.opened(order, 2);
    const sides = {
      process: () => kit.process(order, returnId, { arrived: 2 }),
      cancel: () => kit.cancelFulfilment(order),
    };

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(order);
    await kit.hearReturns(order);

    expect(refusalsOf(handled)).toEqual(turns.map((turn) => (turn === 'process' ? 'done' : ARRIVED)));
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the parcel', ['arrive', 'cancel'], ARRIVED],
    ['the cancel', ['cancel', 'arrive'], LIVE],
  ] as const)('as its parcel comes back: the units come back once, %s first', async (first, turns, refusal) => {
    const { variantId } = await kit.counted(`Cancelled as it arrives, ${first}`);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    const sides = {
      arrive: (): Promise<unknown> => kit.hear(parcelId, 'returned'),
      cancel: (): Promise<unknown> => kit.cancelFulfilment(order),
    };

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(order);
    await kit.cameBack(order, 2, { arrived: 2 });
    await kit.hearReturns(order);

    expect(refusalsOf(handled)).toEqual(turns.map((turn) => (turn === 'arrive' ? 'done' : refusal)));
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 2]]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['yes, the answer first', ['answer', 'cancel'], 'yes', CHANGED],
    ['yes, the cancel first', ['cancel', 'answer'], 'yes', LIVE],
    ['no, the answer first', ['answer', 'cancel'], 'no', CHANGED],
    ['no, the cancel first', ['cancel', 'answer'], 'no', LIVE],
  ] as const)('as the carrier answers: the cancel is refused, %s', async (_case, turns, answer, refusal) => {
    const { variantId } = await kit.counted(`Cancelled as the carrier answers, ${_case}`);
    const order = await kit.ordered(variantId, 2);
    let letCarrierAnswer = (): void => undefined;
    let handing: Promise<unknown> = Promise.resolve();
    await new Promise<void>((resolve, reject) => {
      handing = kit.handed(order, async (input, make) => {
        await new Promise<void>((answered) => {
          letCarrierAnswer = answered;
          resolve();
        });
        return answer === 'yes' ? make() : refusing('carrierRejected')(input, make);
      });
      handing.catch(reject);
    });
    const sides = {
      answer: (): Promise<unknown> => {
        letCarrierAnswer();
        return handing;
      },
      cancel: (): Promise<unknown> => kit.cancelFulfilment(order),
    };

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(order);

    expect(refusalsOf(handled)).toEqual(turns.map((turn) => (turn === 'answer' ? 'done' : refusal)));
    expect((await kit.movesOf(order)).map(({ units }) => units)).toEqual(answer === 'yes' ? [2] : [2, -2]);
    expect(await kit.levelOf(variantId)).toEqual(
      answer === 'yes' ? { onHand: 3, allocated: 0 } : { onHand: 5, allocated: 2 },
    );
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the undispatch', ['undispatch', 'cancel'], CHANGED],
    ['the cancel', ['cancel', 'undispatch'], LIVE],
  ] as const)('as its parcel is undispatched: the units come back once, %s first', async (first, turns, refusal) => {
    const { variantId } = await kit.counted(`Cancelled as it is undispatched, ${first}`);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.undispatchAsked(order);
    const sides = {
      undispatch: () => kit.runParcelAction(parcelId),
      cancel: () => kit.cancelFulfilment(order),
    };

    const handled = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(order);

    expect(refusalsOf(handled)).toEqual(turns.map((turn) => (turn === 'undispatch' ? 'done' : refusal)));
    expect((await kit.movesOf(order)).map(({ units }) => units)).toEqual([2, -2]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });
});
