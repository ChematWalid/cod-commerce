import { type ParcelEndIds, UnknownParcelEndError } from '@cod/plugin-tracking';
import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { OtelCollectionSignals } from '../../infrastructure/collections/collection.signals';
import { ParcelEndsAdapter } from '../../infrastructure/collections/parcel-ends.adapter';
import { CALLER } from '../fakes/wallet-world';

const AT = new Date('2026-12-10T10:00:00Z');
const orderOf = (id: string) => ({ id, orderNumber: `#${id}`, endedAt: AT });

function adapterOver(endIdOf: (tx: unknown, codOrderId: string) => Promise<string | null>) {
  const parcelEndUnknown = vi.fn();
  const ids = { endIdOf } as unknown as ParcelEndIds;
  return {
    parcelEndUnknown,
    ends: new ParcelEndsAdapter(ids, { parcelEndUnknown } as unknown as OtelCollectionSignals),
  };
}

describe('the ends of held orders', () => {
  it('are asked for in the order given, and refused by name, all of them, when one or more are not known', async () => {
    const asked: string[] = [];
    const { ends, parcelEndUnknown } = adapterOver((_tx, id) => {
      asked.push(id);
      if (id === '7') return Promise.reject(new UnknownParcelEndError('5'));
      return Promise.resolve(id === '8' ? '88' : null);
    });

    await expect(ends.giveIds(CALLER.scope, ['7', '8', '9'].map(orderOf))).rejects.toMatchObject({
      code: C.PARCEL_END_UNKNOWN,
      details: {
        orders: [
          { id: '7', orderNumber: '#7' },
          { id: '9', orderNumber: '#9' },
        ],
      },
    });
    expect(asked).toEqual(['7', '8', '9']);
    expect(parcelEndUnknown).toHaveBeenCalledExactlyOnceWith(CALLER.scope, ['7', '9']);
  });

  it('pass when all are known, and hand any other failure on', async () => {
    const known = adapterOver(() => Promise.resolve('88'));
    const broken = adapterOver(() => Promise.reject(new Error('gone')));

    await expect(known.ends.giveIds(CALLER.scope, [orderOf('7')])).resolves.toBeUndefined();
    await expect(broken.ends.giveIds(CALLER.scope, [orderOf('7')])).rejects.toThrow('gone');
    for (const { parcelEndUnknown } of [known, broken]) expect(parcelEndUnknown).not.toHaveBeenCalled();
  });
});
