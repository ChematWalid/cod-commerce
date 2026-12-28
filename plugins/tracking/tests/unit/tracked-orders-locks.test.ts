import { describe, expect, it } from 'vitest';
import { TrackedOrdersAdapter } from '../../infrastructure/tracked-orders.adapter';
import { PARCEL, SCOPE } from '../fixtures/event-world';

describe('the orders a parcel event may touch', () => {
  it('are locked with the originals of its exchanges, all in one order', async () => {
    const locked: string[] = [];
    type Dependencies = ConstructorParameters<typeof TrackedOrdersAdapter>;
    const dispatch = {
      lock: (_scope: unknown, { codOrderId }: { codOrderId: string }) => Promise.resolve(void locked.push(codOrderId)),
    };
    const asked: unknown[] = [];
    const reader = {
      originalsOf: (_scope: unknown, ids: unknown) => {
        asked.push(ids);
        return Promise.resolve([{ codOrderId: '50', storeId: '2', orderId: '9' }]);
      },
    };
    const orders = new TrackedOrdersAdapter(...([dispatch, {}, reader] as unknown as Dependencies));
    const exchange = { ...PARCEL, codOrderId: '70', orderId: '11' };
    const other = { ...PARCEL, codOrderId: '60', orderId: '10' };

    await orders.lockWithOriginals(SCOPE, [exchange, other]);

    expect(asked).toEqual([['70', '60']]);
    expect(locked).toEqual(['50', '60', '70']);
  });
});
