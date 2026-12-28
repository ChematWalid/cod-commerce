import { OutboxRetry } from '@cod/plugin-platform-outbox';
import { describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { MovementRecorder } from '../../application/movement-recorder.service';
import { INVENTORY_ORDERS_CONSUMER } from '../../infrastructure/order-events.consumer';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(1023);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const failed = { outboxId: '7600000000000000001', consumer: INVENTORY_ORDERS_CONSUMER };

describe('a return moves its stock in its own transaction', { timeout: TEST_TIMEOUT_MS }, () => {
  const openReturn = async (name: string) => {
    const { variantId } = await kit.counted(name);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    return { variantId, order, returnId: await kit.opened(order, 2) };
  };
  const failingFor = (failingReturnId: string) => {
    const recorder = suite.app.get(MovementRecorder);
    const record = recorder.record.bind(recorder);
    return vi
      .spyOn(recorder, 'record')
      .mockImplementation((scope, draft) =>
        draft.links.returnId === failingReturnId ? Promise.reject(new Error('the fault')) : record(scope, draft),
      );
  };
  const stockOf = async (variantId: string, order: ConfirmedOrder) => ({
    level: await kit.levelOf(variantId),
    damaged: await kit.damagedOf(variantId),
    history: await kit.historyOf(order),
    back: await kit.goodsBackOf(order),
  });
  const statesOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await kit.returnsOf(codOrderId)).map(({ state }) => state);

  it('so the units are there as soon as it answers, and no event told or put back later moves them again', async () => {
    const { variantId, order, returnId } = await openReturn('There at once');

    await kit.process(order, returnId, { arrived: 2, damaged: 1 });
    const atOnce = await stockOf(variantId, order);
    await kit.sql(
      `INSERT INTO outbox_delivery ("businessId", "createdAt", "outboxId", consumer, status, attempts, "updatedAt")
       VALUES ($1, now(), $2, $3, 'failed', 8, now())`,
      [kit.a().businessId, failed.outboxId, failed.consumer],
    );
    await suite.app.get(OutboxRetry).retry(kit.a().businessId, failed);
    await kit.consume(order);
    await kit.consume(order);

    expect(atOnce).toMatchObject({ level: { onHand: 4, allocated: 0 }, damaged: 1 });
    expect(await kit.costsOf(order)).toMatchObject([{ dispatchedQty: 2, restockedQty: 1, damagedQty: 1 }]);
    expect(await stockOf(variantId, order)).toEqual(atOnce);
    await kit.expectBooksToAgree(variantId);
  });

  it('so it is not processed when its stock cannot move, and counts once when asked again', async () => {
    const { variantId, order, returnId } = await openReturn('Failed, then asked again');
    const before = await stockOf(variantId, order);
    const fault = failingFor(returnId);

    const refused = await kit.askToProcess(order, returnId, { arrived: 2 });
    const afterwards = await stockOf(variantId, order);
    const [states, events] = [await statesOf(order), await kit.processedEventsOf(order.codOrderId)];
    fault.mockRestore();
    await kit.process(order, returnId, { arrived: 2 });

    expect([refused.status, refused.text.includes('the fault')]).toEqual([500, false]);
    expect([afterwards, states, events]).toEqual([before, ['open'], []]);
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 2]]);
    expect((await kit.levelOf(variantId)).onHand).toBe(5);
    await kit.expectBooksToAgree(variantId);
  });

  it('so in bulk one that fails leaves the others processed and on the shelf', async () => {
    const [broken, whole] = [await openReturn('Fails in bulk'), await openReturn('Whole in bulk')];
    const fault = failingFor(broken.returnId);

    const answer = await kit.processAll([broken.returnId, whole.returnId], 'restock');
    fault.mockRestore();

    expect(answer.body['results']).toMatchObject([{ status: 'failed' }, { status: 'done' }]);
    expect([await statesOf(broken.order), await statesOf(whole.order)]).toEqual([['open'], ['processed']]);
    expect((await kit.levelOf(broken.variantId)).onHand).toBe(3);
    expect((await kit.levelOf(whole.variantId)).onHand).toBe(5);
  });

  it('and so does its reversal: all of the correction or nothing, and no event moves it again', async () => {
    const { variantId, order, returnId } = await openReturn('Undone, then asked again');
    await kit.process(order, returnId, { arrived: 2, damaged: 1 });
    const before = await stockOf(variantId, order);
    const fault = failingFor(returnId);

    const refused = await kit.askToCorrect(order, 'on_the_way', { reverseReturnIds: [returnId] });
    const [afterwards, states] = [await stockOf(variantId, order), await statesOf(order)];
    fault.mockRestore();
    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
    const atOnce = await stockOf(variantId, order);
    await kit.consume(order);

    expect([refused.status, afterwards, states]).toEqual([500, before, ['processed']]);
    expect(atOnce).toMatchObject({ level: { onHand: 3, allocated: 0 }, damaged: 0, back: before.back });
    expect(await stockOf(variantId, order)).toEqual(atOnce);
    await kit.expectBooksToAgree(variantId);
  });
});
