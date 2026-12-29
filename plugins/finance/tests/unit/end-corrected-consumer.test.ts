import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { describe, expect, it, vi } from 'vitest';
import type { VoidEndService } from '../../application/collections/void-end.service';
import { EndCorrectedConsumer } from '../../infrastructure/collections/end-corrected.consumer';
import type { EndedParcelsAdapter } from '../../infrastructure/ended-parcels.adapter';
import type { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { CALLER } from '../fakes/wallet-world';

const AT = '2026-12-20T10:00:00.000Z';
const NAMED = { parcelId: '71', codOrderId: '900', storeId: '5' };
const CORRECTED = {
  ...{ ...NAMED, endId: '31', orderId: '12', carrierAccountId: '999', from: 'returned', to: 'on_the_way' },
  ...{ source: 'staff', endedAt: AT, recordedAt: AT },
};
const deliveryOf = (payload: OutboxDelivery['payload']): OutboxDelivery => ({
  ...{
    outboxId: '11',
    createdAt: AT,
    businessId: '9',
    storeId: '5',
    topic: 'parcel.end_corrected',
    aggregateId: '900',
  },
  ...{ payload, consumer: 'finance-end-corrected', idempotencyKey: '11:finance-end-corrected', attempt: 1 },
});

function consumerOver() {
  const carrierOf = vi.fn<EndedParcelsAdapter['carrierOf']>(() => Promise.resolve('8'));
  const apply = vi.fn<VoidEndService['apply']>(() => Promise.resolve('posted'));
  const [register, handled, failed] = [vi.fn(), vi.fn(), vi.fn()];
  const consumer = new EndCorrectedConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    { carrierOf } as unknown as EndedParcelsAdapter,
    { apply } as unknown as VoidEndService,
    { handled, failed } as unknown as FinanceEventSignals,
  );
  const hear = (change: object = {}) => consumer.handle(deliveryOf({ ...CORRECTED, ...change }), CALLER.scope);
  return { consumer, register, carrierOf, apply, handled, failed, hear };
}

describe('hearing that a parcel did not end as it was told', () => {
  it('listens to corrections alone on the order-effects queue', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ name: 'finance-end-corrected', topics: ['parcel.end_corrected'], queue: 'order-effects' },
      }),
    );
  });

  it('voids the end it names, at the carrier the business has for that parcel', async () => {
    const { hear, carrierOf, apply, handled } = consumerOver();

    await hear();

    expect(carrierOf.mock.calls).toEqual([[CALLER.scope, NAMED]]);
    const end = { endId: '31', parcelId: '71', codOrderId: '900', carrierAccountId: '8', end: 'returned' };
    expect(apply.mock.calls).toEqual([[CALLER.scope, end]]);
    expect(handled).toHaveBeenCalledWith(CALLER.scope, 'end-corrected', 'posted');
  });

  it('parks a malformed payload and lets any other failure be told again, writing nothing and counting both', async () => {
    const { hear, carrierOf, apply, failed } = consumerOver();
    const unknown = new Error('no such parcel');
    carrierOf.mockRejectedValueOnce(unknown);

    await expect(hear({ endId: null })).rejects.toMatchObject({ name: 'OutboxParkError' });
    await expect(hear()).rejects.toBe(unknown);
    expect([failed.mock.calls.length, apply.mock.calls]).toEqual([2, []]);
  });
});
