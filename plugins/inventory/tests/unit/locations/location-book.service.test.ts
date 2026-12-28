import { beforeEach, describe, expect, it } from 'vitest';
import { NotEnoughOnShelfError } from '../../../domain/errors';
import { LocationClosedError, LocationNotFoundError } from '../../../domain/locations/errors';
import { DEPOT, LocationWorld } from '../../fakes/location-world';
import { CALLER } from '../../fakes/stock-world';

const VARIANT = '42';

describe('the units of each location', () => {
  let world: LocationWorld;
  let rest: string;
  let depot: string;
  beforeEach(async () => {
    world = new LocationWorld();
    rest = await world.opened();
    depot = await world.admin.create(CALLER, DEPOT);
    world.onHand.set(VARIANT, 10);
  });
  const places = async (variantId = VARIANT) => (await world.book.atPlace(CALLER, [variantId])).get(variantId);

  it('are all at the rest location until another holds some', async () => {
    expect(await places()).toEqual(new Map([[rest, 10]]));

    await world.book.change(CALLER, VARIANT, depot, 4);

    expect(await places()).toEqual(
      new Map([
        [rest, 6],
        [depot, 4],
      ]),
    );
  });

  it('leave the rest location short when the total falls below what the others hold', async () => {
    await world.book.change(CALLER, VARIANT, depot, 4);
    world.onHand.set(VARIANT, 1);

    expect((await places())?.get(rest)).toBe(-3);
  });

  it('are counted for each variant apart', async () => {
    await world.book.change(CALLER, VARIANT, depot, 4);
    world.onHand.set('43', 5);

    expect(await places('43')).toEqual(new Map([[rest, 5]]));
  });

  it('follow the total at the rest location, which stores no quantity of its own', async () => {
    await world.book.change(CALLER, VARIANT, rest, 3);

    expect(await places()).toEqual(new Map([[rest, 10]]));
  });

  it('never fall below zero away from the rest location, and leave no row at zero', async () => {
    await world.book.change(CALLER, VARIANT, depot, 4);

    await expect(world.book.change(CALLER, VARIANT, depot, -5)).rejects.toBeInstanceOf(NotEnoughOnShelfError);
    await world.book.change(CALLER, VARIANT, depot, -4);

    expect(await places()).toEqual(new Map([[rest, 10]]));
  });

  it('go into no closed or unknown location', async () => {
    await world.admin.close(CALLER, depot);

    await expect(world.book.change(CALLER, VARIANT, depot, 1)).rejects.toBeInstanceOf(LocationClosedError);
    await expect(world.book.change(CALLER, VARIANT, '99', 1)).rejects.toBeInstanceOf(LocationNotFoundError);
  });
});

describe('the default location', () => {
  it('follows its flag when it is renamed and another takes its name', async () => {
    const world = new LocationWorld();
    const first = await world.opened();
    await world.admin.change(CALLER, first, { name: 'المخزن' });
    await world.admin.create(CALLER, { ...DEPOT, name: 'My store' });
    world.calls.length = 0;

    expect((await world.book.defaultOf(CALLER)).id).toBe(first);
    expect(world.calls).toEqual(['lock for share']);
  });
});
