import { type ParcelEndIds, UnknownParcelEndError } from '@cod/plugin-tracking';
import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { OtelCollectionSignals } from '../../infrastructure/collections/collection.signals';
import { ParcelEndsAdapter } from '../../infrastructure/collections/parcel-ends.adapter';
import { CALLER } from '../fakes/wallet-world';

const ORDER = { id: '7', orderNumber: '#00000007' };

function adapterOver(endIdOf: () => Promise<string | null>) {
  const parcelEndUnknown = vi.fn();
  const ids = { endIdOf } as unknown as ParcelEndIds;
  return {
    parcelEndUnknown,
    ends: new ParcelEndsAdapter(ids, { parcelEndUnknown } as unknown as OtelCollectionSignals),
  };
}

describe('the end of a held order', () => {
  it('is refused by name, and told, when the history of its parcel does not tell it', async () => {
    const { ends, parcelEndUnknown } = adapterOver(() => Promise.reject(new UnknownParcelEndError('5')));

    await expect(ends.endIdOf(CALLER.scope, ORDER)).rejects.toMatchObject({
      ...{ code: C.PARCEL_END_UNKNOWN, details: { order: ORDER } },
    });
    expect(parcelEndUnknown).toHaveBeenCalledExactlyOnceWith(CALLER.scope, ORDER.id);
  });

  it('is passed on as it is, and so is any other failure', async () => {
    await expect(adapterOver(() => Promise.resolve(null)).ends.endIdOf(CALLER.scope, ORDER)).resolves.toBeNull();
    const { ends, parcelEndUnknown } = adapterOver(() => Promise.reject(new Error('gone')));

    await expect(ends.endIdOf(CALLER.scope, ORDER)).rejects.toThrow('gone');
    expect(parcelEndUnknown).not.toHaveBeenCalled();
  });
});
