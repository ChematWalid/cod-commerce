import {
  EVENT_STOCK_REASONS,
  STOCK_ITEM_NAME_MAX,
  STOCK_REASONS,
  stockMovementRecordedPayloadSchema,
  type StockReason,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DamagedBelowZeroError, MovementNotAllowedError } from '../../domain/errors';
import {
  assertMovementAllowed,
  damagedAfter,
  damagedChangeOf,
  eventItemName,
  leavesCountsAlone,
  shelfChangeOf,
} from '../../domain/movement';
import type { Movement } from '../../domain/movement-types';

const { bucket: buckets, direction: directions } = stockMovementRecordedPayloadSchema.shape;

const isAllowed = (movement: Movement): boolean => {
  try {
    assertMovementAllowed(movement);
    return true;
  } catch (error) {
    if (error instanceof MovementNotAllowedError) return false;
    throw error;
  }
};

const allowedFor = (reason: StockReason): string[] =>
  buckets.options.flatMap((bucket) =>
    directions.options
      .filter((direction) => [0, 1].some((quantity) => isAllowed({ reason, bucket, direction, quantity })))
      .map((direction) => `${bucket} ${direction}`),
  );

describe('what a stock movement may touch', () => {
  it.each<[StockReason, string[]]>([
    ['received', ['shelf in', 'shelf none']],
    ['correction', ['shelf in', 'shelf out', 'shelf none']],
    ['stock_count', ['shelf in', 'shelf out', 'shelf none']],
    ['damaged', ['shelf in', 'shelf out', 'damaged in', 'damaged out']],
    ['theft_or_loss', ['shelf in', 'shelf out']],
    ['promotion_or_gift', ['shelf in', 'shelf out']],
    ['order_dispatched', ['shelf out']],
    ['dispatch_cancelled', ['shelf in']],
    ['return_restocked', ['shelf in', 'shelf out']],
    ['return_damaged', ['damaged in']],
    ['return_missing', ['carrier none']],
    [
      'return_reversed',
      ['shelf in', 'shelf out', 'shelf none', 'damaged out', 'damaged none', 'carrier in', 'carrier none'],
    ],
    ['price_change', ['shelf none']],
    ['parcel_lost', ['shelf out', 'shelf none', 'carrier out']],
    ['parcel_lost_reversed', ['shelf in', 'shelf none', 'carrier in']],
    ['missing_found', ['shelf in']],
    ['missing_damaged', ['damaged in']],
    ['missing_written_off', ['carrier in', 'carrier out']],
    ['transfer', ['shelf in', 'shelf out']],
    ['moved_to_option', ['shelf in', 'shelf out', 'damaged in', 'damaged out']],
    ['entry_corrected', ['shelf in', 'shelf out', 'shelf none']],
  ])('%s: %j', (reason, expected) => {
    expect(allowedFor(reason)).toEqual(expected);
  });

  it('knows a bucket for every shared reason', () => {
    expect(STOCK_REASONS.filter((reason) => allowedFor(reason).length === 0)).toEqual([]);
  });

  it.each([-1, 1.5, Number.NaN, 0])('refuses to move %d units', (quantity) => {
    expect(isAllowed({ reason: 'received', bucket: 'shelf', direction: 'in', quantity })).toBe(false);
  });

  it('counts units that stand still only at the carrier', () => {
    const still = { direction: 'none', quantity: 2 } as const;

    expect(isAllowed({ ...still, reason: 'return_missing', bucket: 'carrier' })).toBe(true);
    expect(isAllowed({ ...still, reason: 'stock_count', bucket: 'shelf' })).toBe(false);
  });
});

describe('what a stock movement changes', () => {
  it('raises or lowers the bucket it names, and only that one', () => {
    const toShelf = { reason: 'correction', bucket: 'shelf', direction: 'in', quantity: 3 } as const;
    const fromShelf = { ...toShelf, direction: 'out' } as const;
    const toDamaged = { reason: 'damaged', bucket: 'damaged', direction: 'in', quantity: 2 } as const;
    const atCarrier = { reason: 'return_missing', bucket: 'carrier', direction: 'none', quantity: 1 } as const;

    expect([toShelf, fromShelf, toDamaged, atCarrier].map(shelfChangeOf)).toEqual([3, -3, 0, 0]);
    expect([toShelf, fromShelf, toDamaged, atCarrier].map(damagedChangeOf)).toEqual([0, 0, 2, 0]);
  });

  it('leaves the shelf alone for a sale and its cancellation, which Vendure counted already, and for a transfer', () => {
    const left = { reason: 'order_dispatched', bucket: 'shelf', direction: 'out', quantity: 2 } as const;
    const back = { reason: 'dispatch_cancelled', bucket: 'shelf', direction: 'in', quantity: 2 } as const;
    const moved = { reason: 'transfer', bucket: 'shelf', direction: 'in', quantity: 2 } as const;
    const others = EVENT_STOCK_REASONS.filter((reason) => ![left, back, moved].some((each) => each.reason === reason));

    expect([left, back, moved].map(shelfChangeOf)).toEqual([0, 0, 0]);
    expect([left, back, moved].map(leavesCountsAlone)).toEqual([true, true, false]);
    expect(others.map((reason) => shelfChangeOf({ reason, bucket: 'shelf', direction: 'in', quantity: 1 }))).toEqual(
      others.map(() => 1),
    );
  });

  it('leaves a count alone with a corrected entry only when that moves no unit', () => {
    const corrected = { reason: 'entry_corrected', bucket: 'shelf' } as const;

    expect(leavesCountsAlone({ ...corrected, direction: 'none', quantity: 0 })).toBe(true);
    expect(leavesCountsAlone({ ...corrected, direction: 'out', quantity: 90 })).toBe(false);
  });

  it('never takes the damaged units below zero', () => {
    expect([damagedAfter(2, 1), damagedAfter(2, -2)]).toEqual([3, 0]);
    expect(() => damagedAfter(2, -3)).toThrow(DamagedBelowZeroError);
  });
});

describe('the item name an event carries', () => {
  it('keeps a name that fits', () => {
    const name = 'ق'.repeat(STOCK_ITEM_NAME_MAX);

    expect(eventItemName(name)).toBe(name);
  });

  it('drops the whole emoji the limit would split', () => {
    const start = 'a'.repeat(STOCK_ITEM_NAME_MAX - 1);

    expect(eventItemName(`${start}👗 rouge`)).toBe(start);
    expect(eventItemName(`${start.slice(3)}👩‍👧 rouge`)).toBe(start.slice(3));
  });
});
