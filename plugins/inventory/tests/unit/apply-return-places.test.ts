import { describe, expect, it } from 'vitest';
import { DEPOT } from '../fakes/location-world';
import { left } from '../fakes/order-world';
import { lineOf, ReturnWorld } from '../fakes/return-world';

describe('a processed return at a location', () => {
  const allGood = lineOf({ damagedQty: 0, missingQty: 0 });

  it('restocks the named one, else the one the parcel left from, else the default', async () => {
    const world = new ReturnWorld();
    const [named, origin] = [await world.locationWorld.added(DEPOT), await world.locationWorld.added(DEPOT)];

    await world.arrived('80', allGood);
    world.origins.set('71', origin);
    await world.arrived('81', allGood);
    await world.arrivedAt(named, '82', allGood);

    expect(world.placed()).toEqual([
      ['shelf', 2, world.main],
      ['shelf', 2, origin],
      ['shelf', 2, named],
    ]);
    expect(world.back.map(({ shelfPlaces }) => shelfPlaces)).toEqual(
      [world.main, origin, named].map((locationId) => [{ locationId, units: 2 }]),
    );
  });

  it('takes the parcel the goods left in for a return that no parcel brought', async () => {
    const world = new ReturnWorld();
    const origin = await world.locationWorld.added(DEPOT);
    world.origins.set('70', origin);

    await world.broughtBack('80', allGood);

    expect(world.placed()).toEqual([['shelf', 2, origin]]);
  });

  it('falls back to the default when the location closed meanwhile, and says so', async () => {
    const world = new ReturnWorld();
    const closed = await world.locationWorld.added(DEPOT);
    world.locationWorld.changeLocation(closed, { isOpen: false });

    await world.arrivedAt(closed, '80', allGood);

    expect(world.journal[0]?.links).toMatchObject({ locationId: world.main, closedLocationId: closed });
  });

  it('gives damaged and missing units no location', async () => {
    const world = new ReturnWorld();

    await world.arrived('80', lineOf());

    expect(world.placed()).toEqual([
      ['shelf', 2, world.main],
      ['damaged', 1, undefined],
      ['carrier', 1, undefined],
    ]);
  });

  it('takes units Vendure had put back from where it put them, and the rest from what is left', async () => {
    const world = new ReturnWorld();
    const depot = await world.locationWorld.added(DEPOT);
    world.locationWorld.onHand.set('42', 9);
    world.locationWorld.unitsAt('42', depot, 1);
    world.moves = [
      left({ units: 3, fulfilmentState: 'Cancelled', shelfCounts: 3, places: [{ locationId: depot, units: 3 }] }),
      left({ units: -3, fulfilmentState: 'Cancelled', shelfCounts: 3, places: [{ locationId: depot, units: -3 }] }),
    ];
    world.out.clear();

    await world.arrived('80', lineOf({ restockQty: 0, damagedQty: 3, missingQty: 0 }));

    expect(world.placed()).toEqual([
      ['shelf', 1, depot],
      ['shelf', 2, world.main],
      ['damaged', 3, undefined],
    ]);
    expect(world.back[0]).toMatchObject({
      shelfMoved: -3,
      shelfPlaces: [
        { locationId: depot, units: -1 },
        { locationId: world.main, units: -2 },
      ],
    });
  });
});
