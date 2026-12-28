import { describe, expect, it } from 'vitest';
import type { GoodsMove } from '../../domain/goods-out';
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
    expect(world.goods.get('42')).toMatchObject({ outQty: 2, journalledNet: 0 });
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
    expect(world.placed.size).toBe(0);
  });

  it('keeps nothing of units placed for a dispatch the carrier has not answered', async () => {
    const world = new OrderWorld();
    world.moves = [left({ fulfilmentState: 'Pending', ...at('8', 2) })];

    await world.hear();

    expect([world.journal, world.goods.size, world.placed.size]).toEqual([[], 0, 0]);
  });
});
