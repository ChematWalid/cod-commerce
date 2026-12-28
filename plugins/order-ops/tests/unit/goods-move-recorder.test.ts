import type { CodOrderReader } from '@cod/plugin-order-intake';
import type { OutboxService } from '@cod/plugin-platform-outbox';
import { orderFulfilmentChangedPayloadSchema } from '@cod/shared';
import type { FulfillmentTransitionData, RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { GoodsMoveRecorder } from '../../infrastructure/vendure/goods-move-recorder';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';

const ORDER_WITHOUT_A_STORE = 43;

function recorderOver(codOrderId: string | null) {
  const add = vi.fn().mockResolvedValue(undefined);
  const stores = {
    storeOf: (_ctx: unknown, { id }: { id: number }) =>
      Promise.resolve(id === ORDER_WITHOUT_A_STORE ? null : { scope: { businessId: '7', storeId: '70' } }),
  };
  const recorder = new GoodsMoveRecorder(
    stores as unknown as OrderMoveRecorder,
    { idOfOrder: () => Promise.resolve(codOrderId) } as unknown as CodOrderReader,
    { add },
  );
  return { recorder, add };
}

const fulfilmentOf = (...orderIds: number[]) =>
  ({
    ctx: {} as RequestContext,
    fulfillment: { id: 5 },
    orders: orderIds.map((id) => ({ id })),
  }) as FulfillmentTransitionData;

describe('GoodsMoveRecorder', () => {
  it("tells the move of the order's store, with every id of the shared contract", async () => {
    const { recorder, add } = recorderOver('1001');

    await recorder.record('Pending', 'Shipped', fulfilmentOf(42));

    expect(add).toHaveBeenCalledTimes(1);
    const [scope, event] = add.mock.calls[0] as [{ businessId: string }, { payload: unknown }];
    expect(scope.businessId).toBe('7');
    expect(event).toMatchObject({ topic: 'order.fulfilment_changed', aggregateId: '1001', storeId: '70' });
    expect(orderFulfilmentChangedPayloadSchema.parse(event.payload)).toMatchObject({
      orderId: '42',
      codOrderId: '1001',
      storeId: '70',
      fulfilmentId: '5',
      to: 'left',
    });
  });

  it('tells nothing of an order that no store owns', async () => {
    const { recorder, add } = recorderOver('1001');

    await recorder.record('Pending', 'Shipped', fulfilmentOf(ORDER_WITHOUT_A_STORE));

    expect(add).not.toHaveBeenCalled();
  });

  it('fails, so the move rolls back, when a store order has no read-model row', async () => {
    const { recorder } = recorderOver(null);

    await expect(recorder.record('Shipped', 'Cancelled', fulfilmentOf(42))).rejects.toThrow('42');
  });
});
