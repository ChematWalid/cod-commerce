import { ACTIVITY_ACTIONS as A } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { LOCATIONS_PER_STORE_MAX } from '../../../domain/constants';
import { IdempotencyKeyReusedError } from '../../../domain/errors';
import {
  LocationCannotBeDefaultError,
  LocationHoldsRestError,
  LocationHoldsStockError,
  LocationIsDefaultError,
  LocationAwaitsAnswerError,
  LocationIsSendingError,
  LocationNotFoundError,
  TooManyLocationsError,
} from '../../../domain/locations/errors';
import { DEPOT, LocationWorld } from '../../fakes/location-world';
import { CALLER } from '../../fakes/stock-world';

describe('the locations of a store', () => {
  let world: LocationWorld;
  let first: string;
  let depot: string;
  beforeEach(async () => {
    world = new LocationWorld();
    first = world.opened();
    depot = await world.added(DEPOT);
    world.activities.length = 0;
    world.calls.length = 0;
  });
  const defaults = () => [...world.locations.values()].filter(({ isDefault }) => isDefault).map(({ id }) => id);
  const told = () => world.activities.map(({ action, locationId }) => [action, locationId]);

  it('gain one that is neither the default nor holds the rest, with an activity entry', async () => {
    const id = await world.added({ ...DEPOT, name: 'Shop' });

    expect(world.locations.get(id)).toMatchObject({ isDefault: false, holdsRest: false, isOpen: true, closedAt: null });
    expect(world.activities).toEqual([{ action: A.LOCATION_CREATED, locationId: id, name: 'Shop' }]);
  });

  it('gain one, not two, when the same request comes again, and it answers the same id', async () => {
    const request = { key: 'sent twice', target: 'location', body: DEPOT };
    const id = await world.added(DEPOT, request);

    expect(await world.added(DEPOT, request)).toBe(id);
    expect(world.locations.size).toBe(3);
    expect(told()).toEqual([[A.LOCATION_CREATED, id]]);
    const other = world.added({ ...DEPOT, name: 'Shop' }, { ...request, body: { ...DEPOT, name: 'Shop' } });
    await expect(other).rejects.toBeInstanceOf(IdempotencyKeyReusedError);
  });

  it('are at most so many, closed ones included, counted under the lock of them all', async () => {
    await world.admin.close(CALLER, depot);
    while (world.locations.size < LOCATIONS_PER_STORE_MAX) await world.added(DEPOT);
    world.calls.length = 0;

    await expect(world.added(DEPOT)).rejects.toBeInstanceOf(TooManyLocationsError);

    expect(world.locations.size).toBe(LOCATIONS_PER_STORE_MAX);
    expect(world.calls).toEqual(['lock for update']);
  });

  it('name the changed fields in the activity entry, and write none when nothing changes', async () => {
    await world.admin.change(CALLER, depot, { name: DEPOT.name, address: 'Rue 1' });
    await world.admin.change(CALLER, depot, { address: 'Rue 1' });

    expect(world.activities).toEqual([
      { action: A.LOCATION_UPDATED, locationId: depot, name: 'Depot', changedFields: ['address'] },
    ]);
  });

  it('do not close while a parcel is being sent from one', async () => {
    world.shipping.push({ codOrderId: '1001', orderNumber: '12', isAwaitingAnswer: false, isBeingSent: true });

    await expect(world.admin.close(CALLER, depot)).rejects.toBeInstanceOf(LocationIsSendingError);

    expect(world.locations.get(depot)?.isOpen).toBe(true);
  });

  it.each([
    ['names the order', ['1002'], '13'],
    ['names no order the member may not open', [], null],
  ])('do not close while a parcel of one waits for an answer, and the refusal %s', async (_name, seen, orderNumber) => {
    world.shipping.push(
      { codOrderId: '1001', orderNumber: '12', isAwaitingAnswer: false, isBeingSent: true },
      { codOrderId: '1002', orderNumber: '13', isAwaitingAnswer: true, isBeingSent: false },
    );
    for (const id of seen) world.visibleOrderIds.add(id);

    await expect(world.admin.close(CALLER, depot)).rejects.toEqual(new LocationAwaitsAnswerError(orderNumber));

    expect(world.locations.get(depot)?.isOpen).toBe(true);
  });

  it.each([
    ['names the order', ['1002'], '13'],
    ['names no order the member may not open', [], null],
  ])(
    'do not close for a shipment without a parcel, which nobody finishes by waiting, and %s',
    async (_name, seen, number) => {
      const shipment = { isAwaitingAnswer: false, isBeingSent: false };
      world.shipping.push(
        { codOrderId: '1001', orderNumber: '12', ...shipment, isBeingSent: true },
        { codOrderId: '1002', orderNumber: '13', ...shipment },
      );
      for (const id of seen) world.visibleOrderIds.add(id);

      await expect(world.admin.close(CALLER, depot)).rejects.toMatchObject({
        code: 'inventory.shipment-unfinished',
        shipment: { orderNumber: number },
      });
    },
  );

  it('have one default at a time, cleared before the next is set, under the lock of them all', async () => {
    await world.admin.makeDefault(CALLER, depot);

    expect(defaults()).toEqual([depot]);
    expect(world.calls).toEqual(['lock for update', `change ${first} isDefault`, `change ${depot} isDefault`]);
    expect(told()).toEqual([[A.LOCATION_DEFAULT_CHANGED, depot]]);
  });

  it('change nothing when the default is made the default again', async () => {
    await world.admin.makeDefault(CALLER, first);

    expect([defaults(), told()]).toEqual([[first], []]);
  });

  it('refuse a closed or a non-shipping default, and leave the old one', async () => {
    const hub = await world.added({ ...DEPOT, shipsFromHere: false });
    await world.admin.close(CALLER, depot);

    for (const id of [hub, depot]) {
      await expect(world.admin.makeDefault(CALLER, id)).rejects.toBeInstanceOf(LocationCannotBeDefaultError);
    }
    expect(defaults()).toEqual([first]);
  });

  it('keep the default open and shipping until another takes over', async () => {
    await world.admin.makeDefault(CALLER, depot);

    await expect(world.admin.close(CALLER, depot)).rejects.toBeInstanceOf(LocationIsDefaultError);
    await expect(world.admin.change(CALLER, depot, { shipsFromHere: false })).rejects.toBeInstanceOf(
      LocationIsDefaultError,
    );

    await world.admin.makeDefault(CALLER, first);
    await world.admin.change(CALLER, depot, { shipsFromHere: false });
    await world.admin.close(CALLER, depot);
    expect(world.locations.get(depot)).toMatchObject({ isOpen: false, shipsFromHere: false });
  });

  it('never close the one that holds the rest, also when another is the default', async () => {
    await world.admin.makeDefault(CALLER, depot);

    await expect(world.admin.close(CALLER, first)).rejects.toBeInstanceOf(LocationHoldsRestError);
  });

  it('close only once empty, and open again', async () => {
    await world.book.change(CALLER, '42', depot, 1);
    await expect(world.admin.close(CALLER, depot)).rejects.toBeInstanceOf(LocationHoldsStockError);
    await world.book.change(CALLER, '42', depot, -1);

    await world.admin.close(CALLER, depot);
    await world.admin.close(CALLER, depot);
    expect(world.locations.get(depot)).toMatchObject({ isOpen: false, closedAt: new Date('2026-12-28T10:00:00Z') });

    await world.admin.reopen(CALLER, depot);
    await world.admin.reopen(CALLER, depot);
    expect(world.locations.get(depot)).toMatchObject({ isOpen: true, closedAt: null });
    expect(told()).toEqual([
      [A.LOCATION_CLOSED, depot],
      [A.LOCATION_REOPENED, depot],
    ]);
  });

  it('find no unknown id', async () => {
    const acts = [
      world.admin.change(CALLER, '99', { name: 'x' }),
      world.admin.makeDefault(CALLER, '99'),
      world.admin.close(CALLER, '99'),
      world.admin.reopen(CALLER, '99'),
    ];

    for (const act of acts) await expect(act).rejects.toBeInstanceOf(LocationNotFoundError);
  });
});
