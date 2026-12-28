import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ReturnedOrdersAdapter } from '../../infrastructure/returned-orders.adapter';

const SCOPE = { businessId: toBusinessId('9') };

function adapterOver(places: readonly { id: string; storeId: string }[]) {
  const calls: string[] = [];
  const called = <T>(name: string, answer: T): Promise<T> => {
    calls.push(name);
    return Promise.resolve(answer);
  };
  type Dependencies = ConstructorParameters<typeof ReturnedOrdersAdapter>;
  const reader = { find: (...[, , id]: unknown[]) => called(`read model ${String(id)}`, null) };
  const reached = { placesOf: () => Promise.resolve(places) };
  const dispatch = {
    lock: (_scope: unknown, order: { codOrderId: string; storeId: string }) =>
      called(`order ${order.codOrderId} of store ${order.storeId}`, undefined),
  };
  const none = {};
  const dependencies = [none, reader, reached, dispatch, none, none, none, none] as unknown as Dependencies;
  return { adapter: new ReturnedOrdersAdapter(...dependencies), calls };
}

describe('the order a return locks', () => {
  it("is locked as every order flow locks it: Vendure's row before the read model's", async () => {
    const { adapter, calls } = adapterOver([{ id: '5', storeId: '2' }]);

    await adapter.find(SCOPE, ['2', '3'], '5', { lock: true });

    expect(calls).toEqual(['order 5 of store 2', 'read model 5']);
  });

  it('is not locked when it is out of reach, or only read', async () => {
    const [foreign, own] = [adapterOver([]), adapterOver([{ id: '5', storeId: '2' }])];

    expect(await foreign.adapter.find(SCOPE, ['3'], '5', { lock: true })).toBeNull();
    await own.adapter.find(SCOPE, ['2'], '5');

    expect([foreign.calls, own.calls]).toEqual([[], ['read model 5']]);
  });
});
