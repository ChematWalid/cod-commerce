import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ParcelEndBackfill } from '../../infrastructure/parcel-end-backfill';

const scopeOf = (id: string) => new RequestTenantScope({} as never, toBusinessId(id));

/** Two businesses, `1` and `2`, each with the parcels `<business>1` and `<business>2`, oldest first. */
function backfillOver({ broken = [], unreadable }: { broken?: readonly string[]; unreadable?: string }) {
  const recorded: string[] = [];
  const logs: unknown[] = [];
  vi.spyOn(Logger, 'error').mockImplementation((message) => void logs.push(JSON.parse(message)));
  const businesses = {
    after: (id?: string) =>
      Promise.resolve(id === undefined ? { scopes: [scopeOf('1')], nextAfter: '1' } : { scopes: [scopeOf('2')] }),
  };
  const transactions = { run: (ctx: unknown, _scope: unknown, work: (tx: unknown) => unknown) => work(ctx) };
  const rows = {
    endedWithoutId: ({ businessId }: { businessId: string }) =>
      businessId === unreadable
        ? Promise.reject(new Error('page away'))
        : Promise.resolve([`${businessId}1`, `${businessId}2`]),
  };
  const parcels = {
    ofOrders: (_scope: unknown, ids: readonly string[]) =>
      Promise.resolve(ids.map((id) => ({ id, state: 'dispatched' }))),
    lock: (_tx: unknown, id: string) => Promise.resolve({ id }),
  };
  const ends = {
    presentOf: ({ businessId }: { businessId: string }, { id }: { id: string }) => {
      if (broken.includes(id)) return Promise.reject(new TypeError('odd history'));
      recorded.push(`${businessId}:${id}`);
      return Promise.resolve(null);
    },
  };
  const orders = { lock: () => Promise.resolve() };
  const backfill = new ParcelEndBackfill(
    ...([businesses, transactions, orders, rows, parcels, ends] as unknown as ConstructorParameters<
      typeof ParcelEndBackfill
    >),
  );
  return { run: backfill.run(), recorded, logs };
}

afterEach(() => vi.restoreAllMocks());

describe('recording the ends of parcels that ended before ends were recorded', () => {
  it('goes through every parcel of every business', async () => {
    // Act
    const { run, recorded } = backfillOver({});

    // Assert
    expect(await run).toEqual({ parcels: 4 });
    expect(recorded).toEqual(['1:11', '1:12', '2:21', '2:22']);
  });

  it('goes on past a parcel that fails in each business, names it, then fails the run', async () => {
    // Act
    const { run, recorded, logs } = backfillOver({ broken: ['11', '21'] });

    // Assert
    await expect(run).rejects.toThrow('The ends of 2 parcels could not be recorded');
    expect(recorded).toEqual(['1:12', '2:22']);
    expect(logs).toEqual([
      { event: 'parcel.end.not_recorded', businessId: '1', parcelId: '11', errorClass: 'TypeError' },
      { event: 'parcel.end.not_recorded', businessId: '2', parcelId: '21', errorClass: 'TypeError' },
    ]);
  });

  it('fails the run when a page cannot be read', async () => {
    // Act
    const { run, recorded } = backfillOver({ unreadable: '2' });

    // Assert
    await expect(run).rejects.toThrow('page away');
    expect(recorded).toEqual(['1:11', '1:12']);
  });
});
