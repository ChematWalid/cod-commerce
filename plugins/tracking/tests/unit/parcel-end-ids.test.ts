import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ParcelEndIds } from '../../application/parcel-end-ids.service';
import { UnknownParcelEndError } from '../../domain/errors';
import type { TrackedParcel } from '../../domain/ports/apply-parcel-event.port';

const TX = { businessId: toBusinessId('9') };
const CARRIED: TrackedParcel = {
  id: '5',
  storeId: '2',
  codOrderId: '3',
  orderId: '4',
  carrierAccountId: '6',
  state: 'dispatched',
  trackingStatus: 'delivered',
  fulfilmentId: '8',
  dispatchedAt: new Date('2026-12-27T10:00:00Z'),
  lastEventAt: null,
  rawStatus: null,
  carrierDeletedAt: null,
  disputedAt: null,
  checksStoppedAt: null,
  lastReportedAt: null,
  reopenedAt: null,
};

function world(parcels: readonly TrackedParcel[], endId: string | null = '700') {
  const steps: string[] = [];
  const ids = new ParcelEndIds({
    parcels: {
      ofOrders: () => Promise.resolve(parcels),
      lock: (_tx, id) => {
        steps.push(`parcel ${id}`);
        return Promise.resolve(parcels.find((parcel) => parcel.id === id) ?? null);
      },
    },
    orders: {
      lock: (_tx, { codOrderId }) => {
        steps.push(`order ${codOrderId}`);
        return Promise.resolve();
      },
    },
    ends: {
      presentOf: (_tx, { id }) => {
        steps.push(`end of ${id}`);
        return Promise.resolve(endId === null ? null : { id: endId });
      },
    },
  });
  return { ids, steps };
}

describe("the id of an order's present end", () => {
  it('is the one of the parcel the carrier has, read under the locks in their order', async () => {
    const { ids, steps } = world([{ ...CARRIED, id: '1', state: 'failed', trackingStatus: null }, CARRIED]);

    expect(await ids.endIdOf(TX, CARRIED.codOrderId)).toBe('700');
    expect(steps).toEqual(['order 3', 'parcel 5', 'end of 5']);
  });

  it.each([
    ['an order without a parcel', []],
    ['a parcel still being sent', [{ ...CARRIED, state: 'dispatching', trackingStatus: null }]],
    ['a parcel on its way', [{ ...CARRIED, trackingStatus: 'in-transit' }]],
  ] as const)('is null for %s', async (_name, parcels) => {
    const { ids } = world(parcels);

    expect(await ids.endIdOf(TX, CARRIED.codOrderId)).toBeNull();
  });

  it('is refused for an ended parcel whose history does not tell its end', async () => {
    const { ids } = world([CARRIED], null);

    await expect(ids.endIdOf(TX, CARRIED.codOrderId)).rejects.toThrow(UnknownParcelEndError);
  });
});
