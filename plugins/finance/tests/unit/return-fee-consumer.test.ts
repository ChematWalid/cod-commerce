import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { describe, expect, it, vi } from 'vitest';
import { PostReturnFeeService } from '../../application/charges/post-return-fee.service';
import type { EndedParcelsAdapter, HeardReturn } from '../../infrastructure/ended-parcels.adapter';
import type { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { ReturnFeeConsumer } from '../../infrastructure/charges/return-fee.consumer';
import { chargeWorld } from '../fakes/charge-world';
import { CALLER } from '../fakes/wallet-world';

const AT = '2026-12-20T10:00:00.000Z';
const MOVED = {
  ...{ orderId: '12', codOrderId: '900', storeId: '5', parcelId: '71' },
  ...{ from: 'in-transit', to: 'returned', at: AT, source: 'carrier', endId: '31' },
};
const deliveryOf = (payload: OutboxDelivery['payload']): OutboxDelivery => ({
  ...{ outboxId: '11', createdAt: AT, businessId: '9', storeId: '5', topic: 'parcel.status_changed' },
  ...{
    aggregateId: '900',
    payload,
    consumer: 'finance-return-fee',
    idempotencyKey: '11:finance-return-fee',
    attempt: 1,
  },
});

interface Facts {
  readonly fee?: number;
  readonly presentEnd?: string | null;
}

function consumerOver({ fee = 350, presentEnd = '31' }: Facts = {}) {
  const world = chargeWorld();
  const carrierAccountId = world.addCarrier({ home: fee });
  const returned = vi.fn(({ endId, ...heard }: HeardReturn) => {
    const known = endId ?? presentEnd;
    return Promise.resolve(known === null ? null : { ...heard, endId: known, carrierAccountId, deliveryType: 'home' });
  });
  const [register, handled, failed] = [vi.fn(), vi.fn(), vi.fn()];
  const consumer = new ReturnFeeConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    { returned: (_tx: unknown, heard: HeardReturn) => returned(heard) } as unknown as EndedParcelsAdapter,
    new PostReturnFeeService(world.ports),
    { handled, failed } as unknown as FinanceEventSignals,
  );
  const hear = (change: object = {}) => consumer.handle(deliveryOf({ ...MOVED, ...change }), CALLER.scope);
  const outcomes = () => handled.mock.calls.map(([, source, outcome]) => [source, outcome] as unknown);
  return { consumer, register, returned, hear, outcomes, failed, entries: world.entries };
}

describe('hearing that a parcel came back', () => {
  it('listens to the stages of parcels alone on the order-effects queue', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'finance-return-fee',
        topics: ['parcel.status_changed'],
        queue: 'order-effects',
      }),
    );
  });

  it('charges one fee on the day of the return, however often it is told', async () => {
    const { hear, entries, outcomes } = consumerOver();

    await hear();
    await hear({ endId: null });

    expect(entries).toMatchObject([
      { kind: 'return-fee', amount: 350, occurredAt: new Date(AT), storeId: '5', codOrderId: '900', parcelId: '71' },
    ]);
    expect(outcomes()).toEqual([
      ['return-fee', 'posted'],
      ['return-fee', 'repeated'],
    ]);
  });

  it.each(['delivered', 'lost', 'in-transit'])('charges nothing for a parcel that is %s', async (to) => {
    const { hear, entries, returned, outcomes } = consumerOver();

    await hear({ to });

    expect([entries, returned.mock.calls, outcomes()]).toEqual([[], [], [['return-fee', 'ignored']]]);
  });

  it.each([
    ['whose end is not known', { presentEnd: null }, { endId: null }],
    ['of an account that charges nothing', { fee: 0 }, {}],
  ])('charges nothing for a return %s', async (_case, facts, change) => {
    const { hear, entries, outcomes } = consumerOver(facts);

    await hear(change);

    expect([entries, outcomes()]).toEqual([[], [['return-fee', 'ignored']]]);
  });

  it('parks a malformed payload and lets any other failure be told again, counting both', async () => {
    const { hear, returned, failed, entries } = consumerOver();
    const unknown = new Error('no such parcel');
    returned.mockRejectedValueOnce(unknown);

    await expect(hear({ parcelId: 'x' })).rejects.toMatchObject({ name: 'OutboxParkError' });
    await expect(hear()).rejects.toBe(unknown);
    expect([failed.mock.calls.length, entries]).toEqual([2, []]);
  });
});
