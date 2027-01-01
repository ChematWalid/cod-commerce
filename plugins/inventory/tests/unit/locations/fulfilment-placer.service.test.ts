import { beforeEach, describe, expect, it } from 'vitest';
import { NotEnoughOnShelfError } from '../../../domain/errors';
import { PlacedWorld } from '../../fakes/placed-world';

let world: PlacedWorld;
beforeEach(() => {
  world = new PlacedWorld();
  world.inStore(5);
});

describe('units that leave with a fulfilment', () => {
  it('leave from the named location', async () => {
    const depot = await world.depotWith(3);
    world.sold(2);

    await world.take(depot);

    expect([await world.unitsAt(depot), await world.unitsAt(world.rest)]).toEqual([1, 2]);
    expect(world.added).toEqual([`1: 2 at ${depot}`]);
  });

  it.each([
    ['nobody named one', false],
    ['the named one was closed since', true],
  ])('leave from the default when %s', async (_case, isNamed) => {
    const depot = await world.depotWith(0, { isOpen: false });
    world.sold(2);

    await world.take(isNamed ? depot : null);

    expect(world.added).toEqual([`1: 2 at ${world.rest}`]);
    expect(await world.unitsAt(world.rest)).toBe(3);
  });

  it('are refused by a location that lacks what the store has, with nothing written', async () => {
    const depot = await world.depotWith(1);
    world.sold(2);

    await expect(world.take(depot)).rejects.toBeInstanceOf(NotEnoughOnShelfError);

    expect(world.added).toEqual([]);
  });

  it.each([
    ['the carrier has the parcel', true, false],
    ['the product is sold when out', false, true],
  ])('leave what the location lacks to the rest when %s', async (_case, isAtCarrier, sellsWhenOut) => {
    const depot = await world.depotWith(1);
    world.sellsWhenOut = sellsWhenOut;
    world.sold(2);

    await world.take(depot, isAtCarrier);

    expect(world.added).toEqual([`1: 1 at ${depot}`, `1: 1 at ${world.rest}`]);
    expect([await world.unitsAt(depot), await world.unitsAt(world.rest)]).toEqual([0, 3]);
  });

  it('remember how often the shelf was counted when a second parcel takes them, and nothing for the first', async () => {
    world.sold(2);
    world.shelfCounts = 3;

    await world.take(null);
    const first = world.moves[0]?.retakenCounts;
    await world.take(null);

    expect([first, world.moves[0]?.retakenCounts]).toEqual([null, 3]);
  });

  it('move to another location when the dispatch is opened again from there, and stay when it is the same', async () => {
    const [first, second] = [await world.depotWith(2), await world.depotWith(2)];
    world.sold(2);
    await world.take(first);
    world.added.length = 0;

    await world.take(first);
    await world.take(second);

    expect(world.added).toEqual([`1: -2 at ${first}`, `1: 2 at ${second}`]);
    expect([await world.unitsAt(first), await world.unitsAt(second)]).toEqual([2, 0]);
  });

  it('are given a location when an attempt from before there were any is opened again', async () => {
    const depot = await world.depotWith(3);
    world.sold(2);

    await world.take(depot);

    expect([await world.unitsAt(depot), await world.unitsAt(world.rest)]).toEqual([1, 2]);
  });

  it('are placed nowhere when nobody counts them', async () => {
    const depot = await world.depotWith(3);
    world.sold(2, { isCounted: false });

    await world.take(depot);

    expect(world.added).toEqual([]);
  });
});

describe('units that come back with a cancelled fulfilment', () => {
  it('go back to where each was', async () => {
    const depot = await world.depotWith(1);
    world.sold(2);
    await world.take(depot, true);
    world.cancelled(2);

    await world.take(null);

    expect([await world.unitsAt(depot), await world.unitsAt(world.rest)]).toEqual([1, 4]);
  });

  it('go to the default when their location was closed since', async () => {
    const depot = await world.depotWith(2);
    world.sold(2);
    await world.take(depot);
    world.change(depot, { isOpen: false });
    world.cancelled(2);
    world.added.length = 0;

    await world.take(null);

    expect(world.added).toEqual([`2: -2 at ${world.rest}`]);
    expect(await world.unitsAt(world.rest)).toBe(5);
  });

  it('stay without a location when they left before there were any', async () => {
    world.sold(2);
    world.cancelled(2);

    await world.take(null);

    expect(world.added).toEqual([]);
    expect(await world.unitsAt(world.rest)).toBe(5);
  });

  it('go to the default when they are counted only since they left, and nowhere when no longer counted', async () => {
    world.sold(2, { isCounted: false });
    world.cancelled(2);

    await world.take(null);
    expect(world.added).toEqual([`2: -2 at ${world.rest}`]);

    const stopped = new PlacedWorld();
    stopped.sold(2);
    await stopped.take(null, true);
    stopped.added.length = 0;
    stopped.cancelled(2, { isCounted: false });
    await stopped.take(null);
    expect(stopped.added).toEqual([]);
  });
});

describe('a location asked before a sale', () => {
  it('is short of units only the rest of the store has', async () => {
    const depot = await world.depotWith(1);

    expect(await world.isShortAt(depot, 1)).toBe(false);
    expect(await world.isShortAt(depot, 2)).toBe(true);
    expect(await world.isShortAt(null, 4)).toBe(false);
    expect(await world.isShortAt(null, 5)).toBe(true);
    expect(await world.isShortAt(depot, 9)).toBe(false);
  });

  it('is not short for a parcel the carrier has, nor of units the same attempt took from it', async () => {
    const depot = await world.depotWith(2);
    world.sold(2);
    await world.take(depot);

    expect(await world.isShortAt(depot, 2)).toBe(true);
    expect(await world.isShortAt(depot, 2, { isAtCarrier: true })).toBe(false);
    expect(await world.isShortAt(depot, 2, { isOpened: true })).toBe(false);
  });
});
