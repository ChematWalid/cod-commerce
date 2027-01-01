import type { GoodsPlace } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { countsAfter } from '../../../domain/packaging/packaging';
import { movementsBetween, PACKAGING_STAGES, stageOf } from '../../../domain/packaging/packaging-stage';
import { left } from '../../fakes/order-world';
import { back } from '../../fakes/return-world';

const at = (place: GoodsPlace, hasReachedBuyer = false) => ({ place, hasReachedBuyer });
const nothing = { restockedQty: 0, damagedQty: 0, missingQty: 0 };
const OUT = [left()];
const CANCELLED = [left({ fulfilmentState: 'Cancelled' }), left({ units: -2, fulfilmentState: 'Cancelled' })];

describe('where the packaging of an order is', () => {
  it.each([
    ['not sent while its parcel is being opened', at('away'), [left({ fulfilmentState: 'Pending' })], [], 'unsent'],
    ['away once the goods left', at('away'), OUT, [], 'away'],
    ['away also with goods nobody counts', at('away'), [left({ isCounted: false })], [], 'away'],
    ['not sent once the parcel was taken back', at('away'), CANCELLED, [], 'unsent'],
    ['away with a second parcel after a first was taken back', at('away'), [...CANCELLED, left()], [], 'away'],
    ['gone with the buyer', at('delivered', true), OUT, [], 'away'],
    [
      'gone with the buyer, whatever comes back later',
      at('delivered', true),
      OUT,
      [back('80', { ...nothing, damagedQty: 2 })],
      'away',
    ],
    ['gone with the buyer, also when the parcel is then said to be back', at('back', true), OUT, [back('80')], 'away'],
    ['lost with its parcel', at('lost'), OUT, [], 'lost'],
    ['lost with its parcel, also when the order was cancelled before', at('lost'), CANCELLED, [], 'lost'],
    ['still away while nobody has handled the return', at('back'), OUT, [], 'away'],
    [
      'on the shelf again with restocked goods',
      at('back'),
      OUT,
      [back('80', { ...nothing, restockedQty: 2 })],
      'restocked',
    ],
    ['damaged when any unit is', at('back'), OUT, [back('80')], 'damaged'],
    ['damaged when any unit was given up', at('back'), OUT, [back('80', { ...nothing, writtenOffQty: 1 })], 'damaged'],
    ['still away while units are only missing', at('back'), OUT, [back('80', { ...nothing, missingQty: 2 })], 'away'],
    ['away again once the return was undone', at('away'), OUT, [], 'away'],
  ] as const)('%s', (...[, standing, moves, returned, stage]) => {
    expect(stageOf(standing, moves, returned)).toBe(stage);
  });
});

describe('the movements from one stage to another', () => {
  const pairs = PACKAGING_STAGES.flatMap((from) => PACKAGING_STAGES.map((to) => [from, to] as const));
  const START = { availableQty: 10, damagedQty: 0 };
  const COUNTS = { unsent: [10, 0], away: [9, 0], restocked: [10, 0], damaged: [9, 1], lost: [9, 1] };

  it.each(pairs)('from %s to %s leave the counts of the second, and back those of the first', (from, to) => {
    const through = [...movementsBetween('unsent', from), ...movementsBetween(from, to)];
    const there = through.reduce(countsAfter, START);
    const again = movementsBetween(to, from).reduce(countsAfter, there);

    expect([there.availableQty, there.damagedQty]).toEqual(COUNTS[to]);
    expect([again.availableQty, again.damagedQty]).toEqual(COUNTS[from]);
  });

  it('have the reasons of orders only, so that no box of an order reads as lost on the shelf', () => {
    const reasons = new Set(pairs.flatMap(([from, to]) => movementsBetween(from, to).map(({ reason }) => reason)));

    expect([...reasons].sort()).toEqual([
      ...['dispatch_cancelled', 'order_dispatched', 'parcel_lost', 'parcel_lost_reversed'],
      ...['return_damaged', 'return_restocked', 'return_reversed'],
    ]);
  });
});
