import { OutboxRetry } from '@cod/plugin-platform-outbox';
import { describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { MovementRecorder } from '../../application/movement-recorder.service';
import { INVENTORY_RETURNS_CONSUMER } from '../../infrastructure/return-processed.consumer';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(1023);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const failed = { outboxId: '7600000000000000001', consumer: INVENTORY_RETURNS_CONSUMER };

describe('a return whose delivery failed', { timeout: TEST_TIMEOUT_MS }, () => {
  it('counts once when it is put back, and every figure ends right', async () => {
    const { variantId } = await kit.counted('Failed, then put back');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'returned');
    const away = await kit.atCarrier();
    await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });
    vi.spyOn(suite.app.get(MovementRecorder), 'record').mockRejectedValueOnce(new Error('the fault'));
    await expect(kit.hearReturns(order)).rejects.toThrow('the fault');
    await kit.sql(
      `INSERT INTO outbox_delivery ("businessId", "createdAt", "outboxId", consumer, status, attempts, "updatedAt")
       VALUES ($1, now(), $2, $3, 'failed', 8, now())`,
      [kit.a().businessId, failed.outboxId, failed.consumer],
    );
    const whileFailed = [(await kit.levelOf(variantId)).onHand, await kit.atCarrier(), await kit.goodsBackOf(order)];

    await suite.app.get(OutboxRetry).retry(kit.a().businessId, failed);
    const [delivery] = await kit.sql('SELECT status, attempts FROM outbox_delivery WHERE "outboxId" = $1', [
      failed.outboxId,
    ]);
    await kit.hearReturns(order);
    await kit.hearReturns(order);

    expect(whileFailed).toEqual([3, away, []]);
    expect(delivery).toEqual({ status: 'enqueued', attempts: 0 });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 4, allocated: 0 });
    expect([await kit.damagedOf(variantId), await kit.atCarrier()]).toEqual([1, away - 2]);
    expect(await kit.costsOf(order)).toMatchObject([{ dispatchedQty: 2, restockedQty: 1, damagedQty: 1 }]);
    expect(await kit.returnMovesOf(order)).toHaveLength(2);
    await kit.expectBooksToAgree(variantId);
  });
});
