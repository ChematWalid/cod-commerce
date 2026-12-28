import type { CodOrderReader } from '@cod/plugin-order-intake';
import type { GoodsPlace } from '@cod/shared';
import { type FulfillmentTransitionData, Logger, type TransactionalConnection } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { ArrivedGoodsGuard } from '../../infrastructure/vendure/arrived-goods-guard';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';

const aMove = { ctx: {}, fulfillment: { id: 5 }, orders: [{ id: 42 }] } as unknown as FulfillmentTransitionData;

function guardOver(place: GoodsPlace | null, isOfAStore = true) {
  const steps: string[] = [];
  const query = {
    select: () => query,
    setLock: () => query,
    where: () => query,
    getOne: () => Promise.resolve(steps.push('order row')),
  };
  const connection = { getRepository: () => ({ createQueryBuilder: () => query }) };
  const orders = { storeOf: () => Promise.resolve(isOfAStore ? { scope: { businessId: '7', storeId: '5' } } : null) };
  const reader = {
    goodsPlaceOf: ({ businessId }: { businessId: unknown }, orderId: string) => {
      steps.push(`goods of ${orderId} in ${String(businessId)}`);
      return Promise.resolve(place);
    },
  };
  const guard = new ArrivedGoodsGuard(
    connection as unknown as TransactionalConnection,
    orders as unknown as OrderMoveRecorder,
    reader as unknown as CodOrderReader,
  );
  return { guard, steps };
}

describe('cancelling a fulfilment', () => {
  const lines: string[] = [];
  beforeEach(() => {
    lines.length = 0;
    vi.spyOn(Logger, 'warn').mockImplementation((line) => lines.push(line));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['back', 'delivered'] as const)(
    'is refused once the goods are %s, and says so by ids only',
    async (place) => {
      const { guard } = guardOver(place);

      expect(await guard.refusalOf('Cancelled', aMove)).toBe(ORDER_OPS_ERROR_CODES.GOODS_ARRIVED);

      const ids = { businessId: '7', orderId: '42', fulfilmentId: '5' };
      expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
        { event: 'order_ops.fulfilment_cancel_refused', ...ids },
      ]);
    },
  );

  it('reads where the goods are only once it holds the order row', async () => {
    const { guard, steps } = guardOver('away');

    expect(await guard.refusalOf('Cancelled', aMove)).toBeUndefined();

    expect(steps).toEqual(['order row', 'goods of 42 in 7']);
    expect(lines).toEqual([]);
  });

  it("lets a cancel through for an order of no store, or not in the store's list yet", async () => {
    expect(await guardOver('back', false).guard.refusalOf('Cancelled', aMove)).toBeUndefined();
    expect(await guardOver(null).guard.refusalOf('Cancelled', aMove)).toBeUndefined();
  });

  it.each(['Pending', 'Shipped', 'Delivered'])('takes no lock for a move to %s', async (to) => {
    const { guard, steps } = guardOver('back');

    expect(await guard.refusalOf(to, aMove)).toBeUndefined();
    expect(steps).toEqual([]);
  });

  it('is refused in words that name the return, in both languages', () => {
    const [group, message] = ORDER_OPS_ERROR_CODES.GOODS_ARRIVED.split('.');

    expect([group, message]).toEqual(['order-ops', 'goods-arrived']);
    expect(en['order-ops']['goods-arrived']).toMatch(/return/);
    expect(ar['order-ops']['goods-arrived']).toMatch(/إرجاع/);
  });
});
