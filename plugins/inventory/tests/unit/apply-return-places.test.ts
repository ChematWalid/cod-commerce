import { describe, expect, it } from 'vitest';
import { countsAt } from '../fakes/bucket-counts';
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

  describe('of units a cancellation had put back at a depot', () => {
    const putBackAtDepot = async () => {
      const world = new ReturnWorld();
      const depot = await world.locationWorld.added(DEPOT);
      const shop = await world.locationWorld.added(DEPOT);
      world.locationWorld.onHand.set('42', 9);
      world.locationWorld.unitsAt('42', depot, 3);
      world.moves = [
        left({ fulfilmentState: 'Cancelled', places: [{ locationId: depot, units: 2 }] }),
        left({ units: -2, fulfilmentState: 'Cancelled', places: [{ locationId: depot, units: -2 }] }),
      ];
      world.counts = countsAt({});
      world.out.clear();
      return { world, depot, shop };
    };
    const moved = ({ journal }: ReturnWorld) =>
      journal.map(({ direction, quantity, links }) => [direction, quantity, links.locationId]);

    it('moves them to the location staff name, and leaves the total', async () => {
      const { world, depot, shop } = await putBackAtDepot();

      await world.arrivedAt(shop, '80', allGood);

      expect(moved(world)).toEqual([
        ['in', 2, shop],
        ['out', 2, depot],
      ]);
      expect(world.back[0]).toMatchObject({
        shelfMoved: 0,
        shelfPlaces: [
          { locationId: shop, units: 2 },
          { locationId: depot, units: -2 },
        ],
      });
    });

    it('moves nothing when staff name the depot itself, or no location', async () => {
      const { world, depot } = await putBackAtDepot();

      await world.arrivedAt(depot, '80', lineOf({ restockQty: 1, damagedQty: 0, missingQty: 0 }));
      await world.arrived('81', lineOf({ restockQty: 1, damagedQty: 0, missingQty: 0 }));

      expect(world.journal).toEqual([]);
    });

    it('restocks them after a count of the depot, and not after one elsewhere', async () => {
      for (const isDepotCounted of [true, false]) {
        const { world, depot, shop } = await putBackAtDepot();
        world.counts = countsAt({ [isDepotCounted ? depot : shop]: 1 });

        await world.arrived('80', allGood);

        expect(moved(world)).toEqual(isDepotCounted ? [['in', 2, world.main]] : []);
      }
    });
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
