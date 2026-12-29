import { toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  IdempotencyKeyReusedError,
  MissingParcelLostError,
  MissingUnitsChangedError,
  MissingUnitsNotFoundError,
} from '../../domain/errors';
import { LocationClosedError, LocationNotFoundError } from '../../domain/locations/errors';
import { unitsAfter } from '../../domain/missing-units';
import { MAIN_LOCATION } from '../fakes/location-rows';
import { MissingWorld } from '../fakes/missing-world';
import { AT } from '../fakes/return-world';

const nothingWritten = ({ settlements, journal, events, activities }: MissingWorld) =>
  [settlements, journal, events, activities].every((written) => written.length === 0);

describe('the units of a return after a settlement', () => {
  const open = { restockedQty: 1, damagedQty: 1, missingQty: 3, writtenOffQty: 2 };

  it.each([
    ['missing', 'restock', { restockedQty: 3, missingQty: 1 }],
    ['missing', 'damaged', { damagedQty: 3, missingQty: 1 }],
    ['missing', 'written-off', { writtenOffQty: 4, missingQty: 1 }],
    ['written-off', 'restock', { restockedQty: 3, writtenOffQty: 0 }],
    ['written-off', 'damaged', { damagedQty: 3, writtenOffQty: 0 }],
  ] as const)('from %s to %s keep their sum', (from, outcome, changed) => {
    expect(unitsAfter(open, { from, outcome, quantity: 2 })).toEqual({ ...open, ...changed });
  });
});

describe('settling missing units', () => {
  it.each([
    ['restock', ['missing_found', 'shelf', 'in'], '5'],
    ['damaged', ['missing_damaged', 'damaged', 'in'], undefined],
    ['written-off', ['missing_written_off', 'carrier', 'out'], undefined],
  ] as const)('as %s records the movement at the price they left at, for the return', async (outcome, kind, at) => {
    const world = new MissingWorld();

    await world.settle({ outcome, note: 'In the van' });

    const [reason, bucket, direction] = kind;
    expect(world.journal).toEqual([
      {
        ...{ reason, bucket, direction, quantity: 1, unitCost: 900, note: 'In the van', actorId: 1 },
        item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'SKU-42' },
        links: { codOrderId: '900', parcelId: '71', returnId: '80', ...(at === undefined ? {} : { locationId: at }) },
      },
    ]);
    expect(world.settlements).toEqual([
      {
        ...{ id: '61', from: 'missing', outcome, quantity: 1, isCounted: true, locationId: at ?? null },
        journalledLost: outcome === 'written-off' ? 1 : 0,
        ...{ shelfCounts: 3, damagedCounts: 1, note: 'In the van', actorId: 1, settledAt: AT },
      },
    ]);
  });

  it('tells it once under its own id, logs who did what, and asks whether the order still has goods out', async () => {
    const world = new MissingWorld();

    const left = await world.settle();

    expect(left).toMatchObject({ restockedQty: 2, missingQty: 1 });
    expect(world.events).toEqual(['61']);
    expect(world.activities).toMatchObject([
      {
        ...{ action: 'inventory.missing.settled', variant: { variantId: '42', name: 'Kaftan' }, reason: 'restock' },
        moved: { settlementId: '61', returnId: '80', codOrderId: '900', from: 'missing', quantity: 1 },
      },
    ]);
    expect(world.calls).toEqual(['order', 'parcel', 'stock 42', 'settle back']);
  });

  const lossesOf = ({ journal }: MissingWorld): number =>
    journal
      .filter(({ reason }) => reason === 'missing_written_off')
      .reduce((sum, { direction, quantity }) => sum + (direction === 'out' ? quantity : -quantity), 0);
  const writtenOff = { outcome: 'written-off' } as const;
  const found = (seen: number, quantity = 1) => ({ from: 'written-off', seen, quantity }) as const;

  it.each([
    [
      'found whole',
      [
        [true, { ...writtenOff, quantity: 2 }],
        [true, found(2, 2)],
      ],
      [2, 0],
    ],
    [
      'found in parts',
      [
        [true, { ...writtenOff, quantity: 2 }],
        [true, found(2)],
        [true, found(1)],
      ],
      [2, 1, 0],
    ],
    [
      'found while nobody counts',
      [
        [true, { ...writtenOff, quantity: 2 }],
        [false, found(2)],
      ],
      [2, 1],
    ],
    [
      'written off uncounted, found counted',
      [
        [false, { ...writtenOff, quantity: 2 }],
        [true, found(2)],
      ],
      [0, 0],
    ],
    [
      'written off twice, once uncounted',
      [
        [true, writtenOff],
        [false, { ...writtenOff, seen: 1 }],
        [true, found(2)],
        [true, found(1)],
      ],
      [1, 1, 0, 0],
    ],
    [
      'written off again after it was found damaged',
      [
        [true, writtenOff],
        [true, { ...found(1), outcome: 'damaged' }],
        [true, { ...writtenOff, seen: 1 }],
      ],
      [1, 0, 1],
    ],
  ] as const)('leaves as lost in the journal what is still written off of it: %s', async (_case, steps, losses) => {
    const world = new MissingWorld();
    const after: number[] = [];

    for (const [isCounted, change] of steps) {
      world.isCounted = isCounted;
      await world.settle(change);
      after.push(lossesOf(world));
    }

    expect(after).toEqual(losses);
    expect(world.goods?.journalledLost).toBe(losses.at(-1));
  });

  it('journals the loss back beside the units found, at the same price', async () => {
    const world = new MissingWorld();
    await world.settle(writtenOff);

    await world.settle(found(1));

    expect(world.journal.slice(1)).toMatchObject([
      { reason: 'missing_written_off', bucket: 'carrier', direction: 'in', quantity: 1, unitCost: 900 },
      { reason: 'missing_found', bucket: 'shelf', direction: 'in', quantity: 1, unitCost: 900 },
    ]);
    expect(world.journal[1]?.links.locationId).toBeUndefined();
  });

  it('changes nothing when the same request comes again, and answers what is open', async () => {
    const world = new MissingWorld();
    const request = world.request();
    await world.settle({}, request);

    const again = await world.settle({}, request);

    expect(again.missingQty).toBe(1);
    expect([world.settlements.length, world.journal.length, world.events.length]).toEqual([1, 1, 1]);
    await expect(world.settle({ outcome: 'damaged' }, { ...request, body: 'other' })).rejects.toThrow(
      IdempotencyKeyReusedError,
    );
  });

  it('refuses a count the member did not see, also one that changed while it waited', async () => {
    const [stale, raced] = [new MissingWorld(), new MissingWorld()];
    raced.onLock = () => {
      if (raced.goods !== null) raced.goods = { ...raced.goods, missingQty: 1 };
    };

    await expect(stale.settle({ seen: 3 })).rejects.toThrow(MissingUnitsChangedError);
    await expect(stale.settle({ from: 'written-off', seen: 1 })).rejects.toThrow(MissingUnitsChangedError);
    await expect(raced.settle()).rejects.toThrow(MissingUnitsChangedError);
    expect([nothingWritten(stale), nothingWritten(raced)]).toEqual([true, true]);
  });

  it('finds nothing of a return that was undone, also while it waited', async () => {
    const [undone, raced] = [new MissingWorld(), new MissingWorld()];
    undone.goods = null;
    raced.onLock = () => {
      raced.goods = null;
    };

    for (const world of [undone, raced]) {
      await expect(world.settle()).rejects.toThrow(MissingUnitsNotFoundError);
      expect(nothingWritten(world)).toBe(true);
    }
  });

  it('refuses the units of a lost parcel', async () => {
    const world = new MissingWorld();
    world.place = 'lost';

    await expect(world.settle()).rejects.toThrow(MissingParcelLostError);
    expect(nothingWritten(world)).toBe(true);
  });

  it('of a product nobody counts changes the figures and tells it, without a movement or a place', async () => {
    const world = new MissingWorld();
    world.isCounted = false;

    await world.settle();

    expect(world.goods).toMatchObject({ restockedQty: 2, missingQty: 1 });
    expect(world.journal).toEqual([]);
    expect(world.settlements).toMatchObject([{ isCounted: false, locationId: null }]);
    expect(world.events).toEqual(['61']);
  });

  describe('puts found units', () => {
    const depotOf = (world: MissingWorld, isOpen = true): string => {
      world.locationWorld.locations.set('101', {
        ...MAIN_LOCATION,
        id: '101',
        holdsRest: false,
        isDefault: false,
        isOpen,
      });
      return '101';
    };
    const placeOf = ({ journal }: MissingWorld) => [journal[0]?.links.locationId, journal[0]?.links.closedLocationId];

    it('where the parcel left from, or at the default once that closed', async () => {
      const [open, closed] = [new MissingWorld(), new MissingWorld()];
      open.origins.set('71', depotOf(open));
      closed.origins.set('71', depotOf(closed, false));

      await open.settle();
      await closed.settle();

      expect([placeOf(open), placeOf(closed)]).toEqual([
        ['101', undefined],
        [closed.main, '101'],
      ]);
      expect([open, closed].map(({ settlements }) => settlements[0]?.locationId)).toEqual(['101', closed.main]);
    });

    it('where the member says, when that is an open location of the store', async () => {
      const world = new MissingWorld();

      await world.settle({ locationId: toSnowflake(depotOf(world)) });

      expect(placeOf(world)).toEqual(['101', undefined]);
    });

    it('nowhere when that location is closed or unknown', async () => {
      const world = new MissingWorld();
      const closed = depotOf(world, false);

      await expect(world.settle({ locationId: toSnowflake(closed) })).rejects.toThrow(LocationClosedError);
      await expect(world.settle({ locationId: toSnowflake('999') })).rejects.toThrow(LocationNotFoundError);
      expect(nothingWritten(world)).toBe(true);
    });
  });
});
