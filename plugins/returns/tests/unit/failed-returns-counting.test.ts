import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { RETURN_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ExchangeReturnService } from '../../application/exchange-return.service';
import { OpenReturnService } from '../../application/open-return.service';
import type { ReturnSettlement } from '../../application/return-settlement';
import { ParcelStatusConsumer } from '../../infrastructure/parcel-status.consumer';
import type { ReturnsSignals } from '../../infrastructure/returns.signals';

const SCOPE = { businessId: '9' } as TenantScope;
const CALLER = { scope: SCOPE, storeIds: ['2'] };
const PARCEL = { codOrderId: '5', storeId: '2', parcelId: '7', at: new Date(0) };
const fault = (): Promise<never> => Promise.reject(new Error('db'));
const FAULT = { outcome: 'failed', errorClass: 'Error' };

/** The real opening service over an order read of the test's choosing. */
function opening(find: () => Promise<unknown>, openFailed = vi.fn(), isExchange = () => Promise.resolve(true)) {
  const orders = {
    find,
    isExchange,
    run: (_ctx: null, _key: string, work: (caller: typeof CALLER) => unknown) => work(CALLER),
  };
  const settlement = { settlePlanned: () => Promise.resolve([]) } as unknown as ReturnSettlement;
  const ports = { orders, signals: { openFailed } } as unknown as ConstructorParameters<
    typeof OpenReturnService<null>
  >[0];
  return { service: new OpenReturnService<null>(ports, settlement), openFailed };
}

describe('a delivery that fails is counted under the kind it has', () => {
  /** The consumer over opening steps of the test's choosing; what was counted of one delivery. */
  async function counted(to: 'delivered' | 'returned', steps: object): Promise<unknown[]> {
    const openFailed = vi.fn();
    const returns = { openExchange: () => Promise.resolve(), openUndelivered: () => Promise.resolve(), ...steps };
    const consumer = new ParcelStatusConsumer(
      {} as OutboxConsumerRegistry,
      returns as unknown as OpenReturnService<RequestContext>,
      { openFailed } as unknown as ReturnsSignals,
    );
    const payload = { codOrderId: '5', storeId: '2', orderId: '1', at: PARCEL.at.toISOString() };
    const moved = { parcelId: '7', from: 'in-transit', to, source: 'carrier' };
    const delivery = { topic: 'parcel.status_changed', payload: { ...payload, ...moved } } as unknown as OutboxDelivery;
    await expect(consumer.handle(delivery, SCOPE)).rejects.toThrow('db');
    return openFailed.mock.calls.map(([failure]) => failure as unknown);
  }
  const about = { businessId: '9', codOrderId: '5', ...FAULT };
  const onExchange = (_scope: unknown, _parcel: unknown, known: () => void): Promise<never> => {
    known();
    return fault();
  };

  it.each([
    ['unknown', 'delivered', { openExchange: fault }],
    ['undelivered', 'returned', { openExchange: fault }],
    ['exchange', 'delivered', { openExchange: onExchange }],
    ['exchange', 'returned', { openExchange: onExchange }],
    ['undelivered', 'returned', { openUndelivered: fault }],
  ] as const)('as %s for a %s parcel', async (kind, to, steps) => {
    expect(await counted(to, steps)).toEqual([{ ...about, kind }]);
  });

  it('says an order is an exchange only when it is one', async () => {
    const heard = vi.fn();
    const find = vi.fn();
    const ordinary = opening(find, vi.fn(), () => Promise.resolve(false));
    const exchange = opening(fault);

    await ordinary.service.openExchange(SCOPE, PARCEL, heard);
    expect(heard).not.toHaveBeenCalled();
    expect(find).not.toHaveBeenCalled();
    await expect(exchange.service.openExchange(SCOPE, PARCEL, heard)).rejects.toThrow('db');
    expect(heard).toHaveBeenCalledOnce();
  });
});

describe('a return staff could not open is counted', () => {
  const away = { id: '5', status: 'Confirmed', deliveredAt: null, returnedAt: null, lostAt: null, items: [] };
  const lost = { ...away, status: 'Returned', lostAt: new Date(0) };

  it.each([
    ['a fault of the server', fault, FAULT],
    ['an order out of reach', () => Promise.resolve(null), { outcome: 'refused', code: C.NOT_FOUND }],
    ['a refusal thrown after the commit', () => Promise.resolve(away), { outcome: 'refused', code: C.NOT_DELIVERED }],
    ['an order whose parcel is lost', () => Promise.resolve(lost), { outcome: 'refused', code: C.NOT_DELIVERED }],
  ])('once, for %s', async (_case, find, failure) => {
    const { service, openFailed } = opening(find);

    await expect(service.open(null, '5', [])).rejects.toThrow();

    expect(openFailed.mock.calls).toEqual([[{ businessId: '9', codOrderId: '5', kind: 'after-delivery', ...failure }]]);
  });
});

describe('processing by the exchange counts what fails before the return is found', () => {
  async function settledBy(find: () => Promise<unknown>): Promise<unknown[]> {
    const settled = vi.fn();
    const orders = {
      find,
      run: (_ctx: null, _key: string, work: (caller: typeof CALLER) => unknown) => work(CALLER),
    };
    const ports = { orders, returns: { ofOrder: () => Promise.resolve([]) }, signals: { settled } };
    const process = vi.fn();
    const service = new ExchangeReturnService<null>(
      { ...ports, now: () => new Date(0) } as unknown as ConstructorParameters<typeof ExchangeReturnService<null>>[0],
      { openExchange: () => Promise.resolve() },
      { process },
    );
    await expect(service.process(null, '6', { products: [] })).rejects.toThrow();
    expect(process).not.toHaveBeenCalled();
    return settled.mock.calls;
  }

  it('as failed, with no kind while the order is unread', async () => {
    expect(await settledBy(fault)).toEqual([[null, undefined, 'single', FAULT]]);
  });

  it('as refused for an order that is no exchange', async () => {
    const calls = await settledBy(() => Promise.resolve({ id: '6', exchangeOfOrderId: null }));

    expect(calls).toEqual([[null, undefined, 'single', { outcome: 'refused', code: C.NOT_FOUND }]]);
  });

  it('under the exchange once the order is known to be one', async () => {
    const calls = await settledBy(() => Promise.resolve({ id: '6', storeId: '2', exchangeOfOrderId: '5' }));

    const known = { kind: 'exchange', codOrderId: '6' };
    expect(calls).toEqual([[null, undefined, 'single', { outcome: 'refused', code: C.NOT_FOUND, ...known }]]);
  });
});

describe('a lost parcel', () => {
  it('settles the exchange it carried and opens no return', async () => {
    const returns = { openExchange: vi.fn(() => Promise.resolve()), openUndelivered: vi.fn() };
    const consumer = new ParcelStatusConsumer(
      {} as OutboxConsumerRegistry,
      returns as unknown as OpenReturnService<RequestContext>,
      {} as ReturnsSignals,
    );
    const facts = { codOrderId: '5', storeId: '2', orderId: '1', at: PARCEL.at.toISOString() };
    const payload = { ...facts, parcelId: '7', from: 'in-transit', to: 'lost', source: 'staff', endId: '8' };

    await consumer.handle({ topic: 'parcel.status_changed', payload } as unknown as OutboxDelivery, SCOPE);

    expect(returns.openExchange).toHaveBeenCalledOnce();
    expect(returns.openUndelivered).not.toHaveBeenCalled();
  });
});
