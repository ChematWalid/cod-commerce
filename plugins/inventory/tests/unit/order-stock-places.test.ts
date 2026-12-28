import { describe, expect, it } from 'vitest';
import type { GoodsMove } from '../../domain/goods-out';
import { MAIN_LOCATION } from '../fakes/location-rows';
import { left, OrderWorld } from '../fakes/order-world';

describe('stock following an order from its locations', () => {
  const at = (locationId: string, units: number) => ({ places: [{ locationId, units }] });
  const told = ({ journal }: OrderWorld) =>
    journal.map(({ reason, quantity, links }) => [reason, quantity, links.locationId, links.closedLocationId]);
  const taken = (locationId: string, more: Partial<GoodsMove> = {}) =>
    left({ units: -2, fulfilmentState: 'Cancelled', ...at(locationId, -2), ...more });

  it('names the location units left from, once however often it is told', async () => {
    const world = new OrderWorld();
    world.moves = [left(at('8', 2))];

    await world.hear();
    await world.hear();

    expect(told(world)).toEqual([['order_dispatched', 2, '8', undefined]]);
    expect(world.goods.get('42')).toMatchObject({ outQty: 2 });
  });

  it('tells both places of units that left from one and came back to the default, also when heard at once', async () => {
    const world = new OrderWorld();
    world.moves = [left({ fulfilmentState: 'Cancelled', ...at('8', 2) }), taken('5')];

    await world.hear();
    await world.hear();

    expect(told(world)).toEqual([
      ['order_dispatched', 2, '8', undefined],
      ['dispatch_cancelled', 2, '5', '8'],
    ]);
  });

  it('names the closed location of the units that come back now, not of an earlier trip', async () => {
    const world = new OrderWorld();
    const [first, second] = [{ fulfilmentId: '31' }, { fulfilmentId: '32' }];
    const firstTrip = [left({ ...first, fulfilmentState: 'Cancelled', ...at('8', 2) }), taken('5', first)];
    const steps = [
      [left({ ...first, ...at('8', 2) })],
      firstTrip,
      [...firstTrip, left({ ...second, ...at('5', 2) })],
      [...firstTrip, left({ ...second, fulfilmentState: 'Cancelled', ...at('5', 2) }), taken('5', second)],
    ];

    for (const moves of steps) {
      world.moves = moves;
      await world.hear();
    }

    expect(told(world)).toEqual([
      ['order_dispatched', 2, '8', undefined],
      ['dispatch_cancelled', 2, '5', '8'],
      ['order_dispatched', 2, '5', undefined],
      ['dispatch_cancelled', 2, '5', undefined],
    ]);
  });

  it.each([
    ['nothing of it was heard', []],
    ['only the first departure was heard', [left(at('8', 2))]],
  ])('names the closed location of an earlier trip heard together with a later one: %s', async (_when, heard) => {
    const world = new OrderWorld();
    const second = { fulfilmentId: '32' };
    world.moves = heard;
    await world.hear();
    world.moves = [
      left({ fulfilmentState: 'Cancelled', ...at('8', 2) }),
      taken('5'),
      left({ ...second, fulfilmentState: 'Cancelled', ...at('5', 2) }),
      taken('5', second),
    ];

    await world.hear();
    await world.hear();

    expect(told(world)).toEqual([
      ['order_dispatched', 2, '8', undefined],
      ['dispatch_cancelled', 2, '5', '8'],
    ]);
  });

  it('tells both places when the units are taken back and sent from elsewhere before anybody heard', async () => {
    const world = new OrderWorld();
    world.moves = [left(at('8', 2))];
    await world.hear();
    world.moves = [
      left({ fulfilmentState: 'Cancelled', ...at('8', 2) }),
      taken('8'),
      left({ fulfilmentId: '32', ...at('9', 2) }),
    ];

    await world.hear();

    expect(told(world).slice(1)).toEqual([
      ['dispatch_cancelled', 2, '8', undefined],
      ['order_dispatched', 2, '9', undefined],
    ]);
  });

  it('keeps units that left before there were locations apart', async () => {
    const world = new OrderWorld();
    world.moves = [left()];
    await world.hear();
    world.moves = [left({ fulfilmentState: 'Cancelled' }), left({ units: -2, fulfilmentState: 'Cancelled' })];

    await world.hear();

    expect(told(world)).toEqual([
      ['order_dispatched', 2, undefined, undefined],
      ['dispatch_cancelled', 2, undefined, undefined],
    ]);
  });

  it.each([
    ['their location', '8', undefined],
    ['the default, their location being closed', '5', '8'],
  ])(
    'tells units that came back to %s after a newer count, once, when nobody had heard they left',
    async (_to, to, from) => {
      const world = new OrderWorld();
      world.moves = [left({ fulfilmentState: 'Cancelled', ...at('8', 2) }), taken(to, { shelfCounts: 1 })];

      await world.hear();
      await world.hear();

      expect(told(world)).toEqual([['dispatch_cancelled', 2, to, from]]);
    },
  );

  it('tells units without a location that came back after a newer count, once', async () => {
    const world = new OrderWorld();
    const back = left({ units: -2, fulfilmentState: 'Cancelled', shelfCounts: 1 });
    world.moves = [left({ fulfilmentState: 'Cancelled' }), back];

    await world.hear();
    await world.hear();

    expect(told(world)).toEqual([['dispatch_cancelled', 2, undefined, undefined]]);
  });

  it('tells nothing of units that left and came back under one count before anybody heard', async () => {
    const world = new OrderWorld();
    world.moves = [left({ fulfilmentState: 'Cancelled', ...at('8', 2) }), taken('8')];

    await world.hear();
    await world.hear();

    expect(world.journal).toEqual([]);
  });

  it('tells a later trip only, when an earlier one left before a count and came back after it, already told', async () => {
    const world = new OrderWorld();
    const trip = [left({ fulfilmentState: 'Cancelled', ...at('8', 2) }), taken('8', { shelfCounts: 1 })];
    world.moves = trip;
    await world.hear();
    world.moves = [...trip, left({ fulfilmentId: '32', shelfCounts: 1, ...at('9', 2) })];

    await world.hear();

    expect(told(world).slice(1)).toEqual([['order_dispatched', 2, '9', undefined]]);
  });

  it('keeps nothing of units placed for a dispatch the carrier has not answered', async () => {
    const world = new OrderWorld();
    world.moves = [left({ fulfilmentState: 'Pending', ...at('8', 2) })];

    await world.hear();

    expect([world.journal, world.goods.size]).toEqual([[], 0]);
  });

  describe('of a lost parcel', () => {
    const lossesOf = ({ journal }: OrderWorld) =>
      journal
        .filter(({ reason }) => reason.startsWith('parcel_lost'))
        .map(({ reason, bucket, quantity, links }) => [reason, bucket, quantity, links.locationId]);
    const putBack = (from: string, to: string) => [left({ fulfilmentState: 'Cancelled', ...at(from, 2) }), taken(to)];

    it('names where the units had left from, in the loss and in its correction', async () => {
      const world = new OrderWorld();
      world.moves = [
        left({
          places: [
            { locationId: '8', units: 1 },
            { locationId: '5', units: 1 },
          ],
        }),
      ];
      world.lostEndId = '600';
      await world.hear();
      world.lostEndId = null;

      await world.hear();
      await world.hear();

      expect(lossesOf(world)).toEqual([
        ['parcel_lost', 'carrier', 1, '8'],
        ['parcel_lost', 'carrier', 1, '5'],
        ['parcel_lost_reversed', 'carrier', 1, '8'],
        ['parcel_lost_reversed', 'carrier', 1, '5'],
      ]);
    });

    it('names the live trip, not one that was taken back', async () => {
      const world = new OrderWorld();
      world.moves = [...putBack('8', '8'), left({ fulfilmentId: '32', ...at('9', 2) })];
      world.parcel = { id: '71', dispatchedAt: null, fulfilmentId: '32' };
      world.lostEndId = '600';

      await world.hear();

      expect(lossesOf(world)).toEqual([['parcel_lost', 'carrier', 2, '9']]);
    });

    it('takes units put back too early from where they went, and gives them back there', async () => {
      const world = new OrderWorld();
      world.locationWorld.locations.set('8', { ...MAIN_LOCATION, id: '8', holdsRest: false, isDefault: false });
      world.locationWorld.onHand.set('42', 9);
      world.locationWorld.unitsAt('42', '8', 1);
      world.moves = putBack('8', '8');
      world.lostEndId = '600';
      await world.hear();
      const whileLost = world.lostPlaces;
      world.lostEndId = null;

      await world.hear();
      await world.hear();

      expect(lossesOf(world)).toEqual([
        ['parcel_lost', 'shelf', 1, '8'],
        ['parcel_lost', 'shelf', 1, world.main],
        ['parcel_lost_reversed', 'shelf', 1, '8'],
        ['parcel_lost_reversed', 'shelf', 1, world.main],
      ]);
      expect([whileLost, world.lostPlaces]).toEqual([
        [
          { locationId: '8', units: 1 },
          { locationId: world.main, units: 1 },
        ],
        [],
      ]);
    });
  });
});
