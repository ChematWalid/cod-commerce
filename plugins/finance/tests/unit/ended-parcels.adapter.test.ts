import type { ParcelRepository } from '@cod/plugin-carriers';
import type { CodOrderDispatchReader } from '@cod/plugin-order-intake';
import type { ParcelEndIds } from '@cod/plugin-tracking';
import { describe, expect, it } from 'vitest';
import { EndedParcelsAdapter } from '../../infrastructure/ended-parcels.adapter';
import { CALLER } from '../fakes/wallet-world';

const TX = CALLER.scope;
const NAMED = { parcelId: '71', codOrderId: '900', storeId: '5' };
const RETURNED = { state: 'dispatched', trackingStatus: 'returned' };
const LOST = { state: 'dispatched', trackingStatus: 'lost' };
const heardLost = (endId: string | null = '31') => ({ ...NAMED, endId, lostAt: new Date('2026-12-20T10:00:00Z') });
const heard = (endId: string | null = '31') => ({ ...NAMED, endId, returnedAt: new Date('2026-12-20T10:00:00Z') });

interface Facts {
  readonly now?: typeof RETURNED;
  readonly presentEnd?: string | null;
  readonly hasOrder?: boolean;
}

function adapterOver({ now = RETURNED, presentEnd = '32', hasOrder = true }: Facts = {}) {
  let parcel = { ...NAMED, ...RETURNED, carrierAccountId: '8' };
  const parcels = { find: (_tx: unknown, id: string) => Promise.resolve(id === NAMED.parcelId ? parcel : null) };
  const orders = {
    findForDispatch: (_tx: unknown, [storeId]: string[], [id]: string[]) =>
      Promise.resolve(hasOrder && storeId === '5' && id === '900' ? [{ id, deliveryType: 'desk' }] : []),
  };
  const ends = {
    endIdOf: () => {
      parcel = { ...parcel, ...now };
      return Promise.resolve(presentEnd);
    },
  };
  return new EndedParcelsAdapter(
    parcels as unknown as ParcelRepository,
    orders as unknown as CodOrderDispatchReader,
    ends as unknown as ParcelEndIds,
  );
}

describe('the parcel an event names', () => {
  it('is found with its carrier account, and home or desk by its order', async () => {
    expect(await adapterOver().returned(TX, heard())).toEqual({
      ...{ ...heard(), carrierAccountId: '8', deliveryType: 'desk' },
    });
    expect(await adapterOver().carrierOf(TX, NAMED)).toBe('8');
  });

  it('takes the id of its present return when the event has none', async () => {
    expect(await adapterOver().returned(TX, heard(null))).toMatchObject({ endId: '32' });
  });

  it.each([
    ['no parcel of the order has ended', { presentEnd: null }],
    ['the parcel was corrected and delivered since', { now: { state: 'dispatched', trackingStatus: 'delivered' } }],
  ])('is no return when the event has no id and %s', async (_case, facts) => {
    expect(await adapterOver(facts).returned(TX, heard(null))).toBeNull();
  });

  it('is found lost with its carrier account, and takes the id of its present loss when the event has none', async () => {
    const lost = { ...heardLost(), carrierAccountId: '8' };

    expect(await adapterOver().lost(TX, heardLost())).toEqual(lost);
    expect(await adapterOver({ now: LOST }).lost(TX, heardLost(null))).toEqual({ ...lost, endId: '32' });
    expect(await adapterOver().lost(TX, heardLost(null))).toBeNull();
  });

  it.each([
    ['the parcel', { parcelId: '72' }],
    ['the order', { codOrderId: '901' }],
    ['the store', { storeId: '6' }],
  ])('fails, to be told again, when the business has not %s it names', async (_case, change) => {
    const notFound = { code: 'finance.ended-parcel-not-found' };

    await expect(adapterOver().returned(TX, { ...heard(), ...change })).rejects.toMatchObject(notFound);
    await expect(adapterOver().lost(TX, { ...heardLost(), ...change })).rejects.toMatchObject(notFound);
    await expect(adapterOver().carrierOf(TX, { ...NAMED, ...change })).rejects.toMatchObject(notFound);
  });

  it('fails when its order cannot be read', async () => {
    await expect(adapterOver({ hasOrder: false }).returned(TX, heard())).rejects.toMatchObject({
      code: 'finance.ended-parcel-not-found',
    });
  });
});
