import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { OutboxTopic } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { LostParcelService } from '../../application/dues/lost-parcel.service';
import { LostParcelConsumer } from '../../infrastructure/dues/lost-parcel.consumer';
import type { EndedParcelsAdapter } from '../../infrastructure/ended-parcels.adapter';
import type { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { CALLER } from '../fakes/wallet-world';

const AT = '2026-12-20T10:00:00.000Z';
const CORRECTED_AT = '2026-12-24T10:00:00.000Z';
const NAMED = { parcelId: '71', codOrderId: '900', storeId: '5' };
const LOST = { ...NAMED, endId: '31', carrierAccountId: '8', lostAt: new Date(AT) };
const MOVED = { ...NAMED, orderId: '12', endId: '31', from: 'in-transit', to: 'lost', at: AT, source: 'staff' };
const CORRECTED = {
  ...{ ...NAMED, endId: '31', orderId: '12', carrierAccountId: '999', from: 'lost', to: 'on_the_way' },
  ...{ source: 'staff', endedAt: AT, recordedAt: CORRECTED_AT },
};

const deliveryOf = (topic: OutboxTopic, payload: OutboxDelivery['payload']): OutboxDelivery => ({
  ...{ outboxId: '11', createdAt: AT, businessId: '9', storeId: '5', topic, aggregateId: '900', payload },
  ...{ consumer: 'finance-lost-parcel', idempotencyKey: '11:finance-lost-parcel', attempt: 1 },
});

function consumerOver() {
  const lost = vi.fn<EndedParcelsAdapter['lost']>(() => Promise.resolve(LOST));
  const carrierOf = vi.fn<EndedParcelsAdapter['carrierOf']>(() => Promise.resolve('8'));
  const open = vi.fn<LostParcelService['open']>(() => Promise.resolve('posted'));
  const reverse = vi.fn<LostParcelService['reverse']>(() => Promise.resolve('posted'));
  const [register, handled, failed] = [vi.fn(), vi.fn(), vi.fn()];
  const consumer = new LostParcelConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    { lost, carrierOf } as unknown as EndedParcelsAdapter,
    { open, reverse } as unknown as LostParcelService,
    { handled, failed } as unknown as FinanceEventSignals,
  );
  const moved = (change: object = {}) =>
    consumer.handle(deliveryOf('parcel.status_changed', { ...MOVED, ...change }), CALLER.scope);
  const corrected = (change: object = {}) =>
    consumer.handle(deliveryOf('parcel.end_corrected', { ...CORRECTED, ...change }), CALLER.scope);
  return { consumer, register, lost, carrierOf, open, reverse, handled, failed, moved, corrected };
}

describe('hearing that a parcel is lost, or is not', () => {
  it('listens to moves and corrections on the order-effects queue', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    const topics = ['parcel.status_changed', 'parcel.end_corrected'];
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'finance-lost-parcel', topics, queue: 'order-effects' }),
    );
  });

  it('opens a compensation at the carrier the business has for that parcel', async () => {
    const { moved, lost, open, handled } = consumerOver();

    await moved();

    expect(lost.mock.calls).toEqual([[CALLER.scope, { ...NAMED, endId: '31', lostAt: new Date(AT) }]]);
    expect(open.mock.calls).toEqual([[CALLER.scope, LOST]]);
    expect(handled).toHaveBeenCalledWith(CALLER.scope, 'lost-parcel', 'posted');
  });

  it('reverses it when the parcel is not lost, with the day of the correction', async () => {
    const { corrected, carrierOf, reverse } = consumerOver();

    await corrected();

    expect(carrierOf.mock.calls).toEqual([[CALLER.scope, NAMED]]);
    expect(reverse.mock.calls).toEqual([[CALLER.scope, LOST, new Date(CORRECTED_AT)]]);
  });

  it('ignores every other move, and the correction of a delivery or a return', async () => {
    const { moved, corrected, open, reverse, handled } = consumerOver();

    for (const to of ['returned', 'delivered', 'in-transit']) await moved({ to });
    for (const from of ['returned', 'delivered']) await corrected({ from });

    expect([open.mock.calls, reverse.mock.calls]).toEqual([[], []]);
    expect(handled.mock.calls.map(([, , outcome]: unknown[]) => outcome)).toEqual(Array(5).fill('ignored'));
  });

  it('ignores a loss told without its end once the parcel is not lost any more', async () => {
    const { moved, lost, open, handled } = consumerOver();
    lost.mockResolvedValueOnce(null);

    await moved({ endId: null });

    expect(open).not.toHaveBeenCalled();
    expect(handled).toHaveBeenCalledWith(CALLER.scope, 'lost-parcel', 'ignored');
  });

  it('parks a malformed payload and lets any other failure be told again, writing nothing and counting both', async () => {
    const { moved, corrected, lost, open, reverse, failed } = consumerOver();
    const unknown = new Error('no such parcel');
    lost.mockRejectedValueOnce(unknown);

    await expect(corrected({ endId: null })).rejects.toMatchObject({ name: 'OutboxParkError' });
    await expect(moved({ parcelId: null })).rejects.toMatchObject({ name: 'OutboxParkError' });
    await expect(moved()).rejects.toBe(unknown);

    expect([failed.mock.calls.length, open.mock.calls, reverse.mock.calls]).toEqual([3, [], []]);
  });
});
