import { describe, expect, it } from 'vitest';
import type { BucketCounts } from '../../domain/ports/movement-recorder.port';
import { countsAt } from '../fakes/bucket-counts';
import { MAIN_LOCATION } from '../fakes/location-rows';
import { left, OrderWorld } from '../fakes/order-world';

const at = (locationId: string, units: number) => ({ places: [{ locationId, units }] });
const taken = (locationId: string) => left({ units: -2, fulfilmentState: 'Cancelled', ...at(locationId, -2) });

describe('the units of a lost parcel at their locations', () => {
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
        { locationId: '8', units: 1, shelfCounts: 0 },
        { locationId: world.main, units: 1, shelfCounts: 0 },
      ],
      [],
    ]);
  });

  const lostFromDepot = async (countedMeanwhile: 'before the loss' | 'after the loss', counts: BucketCounts) => {
    const world = new OrderWorld();
    world.locationWorld.locations.set('8', { ...MAIN_LOCATION, id: '8', holdsRest: false, isDefault: false });
    world.locationWorld.onHand.set('42', 9);
    world.locationWorld.unitsAt('42', '8', 4);
    world.moves = putBack('8', '8');
    if (countedMeanwhile === 'before the loss') world.counts = counts;
    world.lostEndId = '600';
    await world.hear();
    world.counts = counts;
    world.lostEndId = null;
    await world.hear();
    await world.hear();
    return lossesOf(world);
  };

  it.each(['before the loss', 'after the loss'] as const)(
    'follows units put back at a depot though another location was counted %s',
    async (when) => {
      expect(await lostFromDepot(when, countsAt({ '9': 1 }, 1))).toEqual([
        ['parcel_lost', 'shelf', 2, '8'],
        ['parcel_lost_reversed', 'shelf', 2, '8'],
      ]);
    },
  );

  it.each([
    ['before the loss', [['parcel_lost', 'shelf', 0, undefined]]],
    [
      'after the loss',
      [
        ['parcel_lost', 'shelf', 2, '8'],
        ['parcel_lost_reversed', 'shelf', 0, undefined],
      ],
    ],
  ] as const)('leaves them as counted when the depot itself was counted %s', async (when, expected) => {
    expect(await lostFromDepot(when, countsAt({ '8': 1 }))).toEqual(expected);
  });
});
