import { ACTIVITY_ACTIONS as A } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LocationCannotBeDefaultError,
  LocationHoldsRestError,
  LocationHoldsStockError,
  LocationIsDefaultError,
  LocationNotFoundError,
} from '../../../domain/locations/errors';
import { DEPOT, LocationWorld } from '../../fakes/location-world';
import { CALLER } from '../../fakes/stock-world';

describe('the locations of a store', () => {
  let world: LocationWorld;
  let first: string;
  let depot: string;
  beforeEach(async () => {
    world = new LocationWorld();
    first = await world.opened();
    depot = await world.admin.create(CALLER, DEPOT);
    world.activities.length = 0;
    world.calls.length = 0;
  });
  const defaults = () => [...world.locations.values()].filter(({ isDefault }) => isDefault).map(({ id }) => id);
  const told = () => world.activities.map(({ action, locationId }) => [action, locationId]);

  it('start with one that is open, ships, is the default and holds the rest', async () => {
    const fresh = new LocationWorld();
    await fresh.opened();

    expect([...fresh.locations.values()]).toEqual([
      expect.objectContaining({
        name: 'My store',
        isOpen: true,
        shipsFromHere: true,
        isDefault: true,
        holdsRest: true,
      }),
    ]);
    expect(fresh.activities).toEqual([]);
  });

  it('gain one that is neither the default nor holds the rest, with an activity entry', async () => {
    const id = await world.admin.create(CALLER, { ...DEPOT, name: 'Shop' });

    expect(world.locations.get(id)).toMatchObject({ isDefault: false, holdsRest: false, isOpen: true, closedAt: null });
    expect(world.activities).toEqual([{ action: A.LOCATION_CREATED, locationId: id, name: 'Shop' }]);
  });

  it('name the changed fields in the activity entry, and write none when nothing changes', async () => {
    await world.admin.change(CALLER, depot, { name: DEPOT.name, address: 'Rue 1' });
    await world.admin.change(CALLER, depot, { address: 'Rue 1' });

    expect(world.activities).toEqual([
      { action: A.LOCATION_UPDATED, locationId: depot, name: 'Depot', changedFields: ['address'] },
    ]);
  });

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
    const hub = await world.admin.create(CALLER, { ...DEPOT, shipsFromHere: false });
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
