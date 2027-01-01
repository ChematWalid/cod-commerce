import type { SettlementOutcome } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { SettledUnits } from '../../domain/ports/return-stock.port';
import { lossUndoneBy, movementsOfReversal } from '../../domain/return-reversal';
import { countsAt, wholeCounts } from '../fakes/bucket-counts';

const told = ({ movements }: ReturnType<typeof movementsOfReversal>) =>
  movements.map(({ reason, bucket, direction, quantity }) => [reason, bucket, direction, quantity]);
const moved = (shelfMoved: number, damagedMoved: number, missingQty = 0) => ({
  ...{ shelfMoved, shelfPlaces: [], damagedMoved, missingQty, shelfCounts: 4, damagedCounts: 7 },
  settled: [],
});
const now = (damagedQty: number, { shelf = 4, damaged = 7, mended = 0 } = {}) => ({
  ...{ damagedQty, mendedAt: mended === 0 ? [] : [{ locationId: '5', units: mended }] },
  counts: wholeCounts(shelf, damaged),
});

const places = (depot: number, shop: number) => [
  { locationId: 'depot', units: depot },
  { locationId: 'shop', units: shop },
];
const countedAt = (locationId: string) => ({ ...now(0), counts: countsAt({ [locationId]: 5 }) });

describe('undoing what a return moved', () => {
  it('takes good units off the shelf, broken ones off damaged, and notes the missing ones', () => {
    expect(told(movementsOfReversal(moved(2, 1, 1), now(5)))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
      ['return_reversed', 'damaged', 'out', 1],
      ['return_reversed', 'carrier', 'none', 1],
    ]);
  });

  it('puts back on the shelf what the return had taken off it', () => {
    expect(told(movementsOfReversal(moved(-1, 1), now(1)))).toEqual([
      ['return_reversed', 'shelf', 'in', 1],
      ['return_reversed', 'damaged', 'out', 1],
    ]);
  });

  it('takes broken units that were put on the shelf since off the shelf', () => {
    expect(told(movementsOfReversal(moved(1, 2), now(1, { mended: 1 })))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
      ['return_reversed', 'damaged', 'out', 1],
    ]);
  });

  it('takes them off a shelf that was counted before they were put there', () => {
    expect(told(movementsOfReversal(moved(0, 2), now(0, { shelf: 5, mended: 2 })))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
    ]);
  });

  it('leaves alone those a later count of the shelf took in, and says so', () => {
    expect(told(movementsOfReversal(moved(0, 2), now(0, { shelf: 5, mended: 0 })))).toEqual([
      ['return_reversed', 'shelf', 'none', 0],
    ]);
    expect(told(movementsOfReversal(moved(1, 2), now(0, { shelf: 5, mended: 1 })))).toEqual([
      ['return_reversed', 'shelf', 'out', 1],
      ['return_reversed', 'shelf', 'none', 0],
    ]);
  });

  it.each([
    [
      'the shelf',
      { shelf: 5 },
      [
        ['shelf', 'none', 0],
        ['damaged', 'out', 1],
      ],
    ],
    [
      'damaged',
      { damaged: 8 },
      [
        ['shelf', 'out', 2],
        ['damaged', 'none', 0],
      ],
    ],
    [
      'both',
      { shelf: 5, damaged: 8 },
      [
        ['shelf', 'none', 0],
        ['damaged', 'none', 0],
      ],
    ],
  ])('leaves %s alone once it was counted since, and says so', (_case, counts, expected) => {
    expect(told(movementsOfReversal(moved(2, 1), now(1, counts))).map(([, ...rest]) => rest)).toEqual(expected);
  });

  it('says nothing of a bucket the return had not moved', () => {
    expect(told(movementsOfReversal(moved(0, 0), now(0, { shelf: 5, damaged: 8 })))).toEqual([]);
  });

  describe('at the locations it used', () => {
    const put = (...shelfPlaces: readonly { locationId: string; units: number }[]) => ({
      ...moved(0, 0),
      ...{ shelfPlaces, shelfCounts: 0, damagedCounts: 0 },
    });
    const stock = (counts = countsAt({})) => ({ damagedQty: 0, mendedAt: [], counts });

    it('leaves alone only what is at a location counted since', () => {
      const there = put({ locationId: '8', units: 2 }, { locationId: '9', units: 1 });
      const { offShelf, movements } = movementsOfReversal(there, stock(countsAt({ '8': 1 })));

      expect(offShelf).toEqual([{ locationId: '9', units: 1 }]);
      expect(movements.map(({ direction, quantity }) => [direction, quantity])).toEqual([
        ['out', 1],
        ['none', 0],
      ]);
    });

    it('takes no notice of a count elsewhere, also for units from before there were locations', () => {
      const unplaced = { ...put(), shelfMoved: 2 };

      expect(movementsOfReversal(put({ locationId: '8', units: 2 }), stock(countsAt({ '9': 1 }, 1))).offShelf).toEqual([
        { locationId: '8', units: 2 },
      ]);
      expect(movementsOfReversal(unplaced, stock(countsAt({ '9': 1 }))).offShelf).toEqual([
        { locationId: null, units: 2 },
      ]);
      expect(movementsOfReversal(unplaced, stock(countsAt({ '5': 1 }, 1))).offShelf).toEqual([]);
    });

    it('moves units a return had moved between two locations back, though the total stays', () => {
      const between = put({ locationId: '9', units: 2 }, { locationId: '8', units: -2 });

      expect(movementsOfReversal(between, stock())).toMatchObject({
        backOnShelf: [{ locationId: '8', units: 2 }],
        offShelf: [{ locationId: '9', units: 2 }],
        movements: [
          { direction: 'in', quantity: 2 },
          { direction: 'out', quantity: 2 },
        ],
      });
    });

    it('takes mended units from where they were mended, and leaves the others for the next return', () => {
      const mendedAt = [
        { locationId: '8', units: 1 },
        { locationId: '9', units: 2 },
      ];
      const damaged = { ...put(), damagedMoved: 2 };

      const { offShelf, stockAfter } = movementsOfReversal(damaged, { ...stock(), mendedAt });

      expect(offShelf).toEqual([
        { locationId: '8', units: 1 },
        { locationId: '9', units: 1 },
      ]);
      expect(stockAfter.mendedAt).toEqual([{ locationId: '9', units: 1 }]);
    });
  });

  it.each(['depot', 'shop'])('keeps units moved between locations where they are once %s was counted', (counted) => {
    const carried = { ...moved(0, 0), shelfPlaces: places(-2, 2) };

    const reversal = movementsOfReversal(carried, countedAt(counted));

    expect([reversal.backOnShelf, reversal.offShelf]).toEqual([[], []]);
    expect(told(reversal)).toEqual([['return_reversed', 'shelf', 'none', 0]]);
  });

  it.each([
    ['depot', places(-2, 3), { backOnShelf: [], offShelf: [{ locationId: 'shop', units: 1 }] }],
    ['shop', places(-2, 1), { backOnShelf: [{ locationId: 'depot', units: 1 }], offShelf: [] }],
  ])(
    'still undoes what the return added or took when the %s side of a move was counted',
    (counted, parts, expected) => {
      const carried = { ...moved(0, 0), shelfPlaces: parts };

      const { backOnShelf, offShelf } = movementsOfReversal(carried, countedAt(counted));

      expect({ backOnShelf, offShelf }).toEqual(expected);
    },
  );
});

describe('undoing what was settled since the return', () => {
  const settledAs = (outcome: SettlementOutcome, change: Partial<SettledUnits> = {}): SettledUnits => ({
    ...{ outcome, quantity: 1, isCounted: true, journalledLost: 0, shelfCounts: 4, damagedCounts: 7 },
    locationId: outcome === 'restock' ? 'depot' : null,
    ...change,
  });
  const withSettled = (...settled: readonly SettledUnits[]) => ({ ...moved(2, 1), settled });
  const kinds = (reversal: ReturnType<typeof movementsOfReversal>) => told(reversal).map(([, ...rest]) => rest);

  it('takes found units off the shelf and broken ones off damaged, with those of the return', () => {
    const reversal = movementsOfReversal(withSettled(settledAs('restock'), settledAs('damaged')), now(5));

    expect(kinds(reversal)).toEqual([
      ['shelf', 'out', 3],
      ['damaged', 'out', 2],
    ]);
    expect(reversal.offShelf).toEqual([
      { locationId: null, units: 2 },
      { locationId: 'depot', units: 1 },
    ]);
  });

  it('still takes units off that were settled after the count that keeps what the return moved', () => {
    const later = { shelfCounts: 5, damagedCounts: 8 };
    const settled = withSettled(settledAs('restock', later), settledAs('damaged', later));

    expect(kinds(movementsOfReversal(settled, now(5, { shelf: 5, damaged: 8 })))).toEqual([
      ['shelf', 'out', 1],
      ['shelf', 'none', 0],
      ['damaged', 'none', 0],
      ['damaged', 'out', 1],
    ]);
  });

  it('leaves both as counted, and says so once, when the count came after the settlement', () => {
    const settled = withSettled(settledAs('restock'), settledAs('restock'), settledAs('damaged'));

    expect(kinds(movementsOfReversal(settled, now(5, { shelf: 5, damaged: 8 })))).toEqual([
      ['shelf', 'none', 0],
      ['damaged', 'none', 0],
    ]);
  });

  it('looks at a count of the location the found units went to only', () => {
    const found = { ...moved(0, 0), settled: [settledAs('restock'), settledAs('restock', { locationId: 'shop' })] };

    expect(movementsOfReversal(found, countedAt('depot')).offShelf).toEqual([{ locationId: 'shop', units: 1 }]);
  });

  it('puts units it once took off the shelf back, less those found since', () => {
    const takenOff = { ...moved(0, 0), shelfPlaces: [{ locationId: 'depot', units: -2 }] };
    const settled = [settledAs('restock')];

    expect(movementsOfReversal({ ...takenOff, settled }, now(0)).backOnShelf).toEqual([
      { locationId: 'depot', units: 1 },
    ]);
  });

  it('takes a broken unit that was mended since off the shelf', () => {
    const settled = { ...moved(0, 0), settled: [settledAs('damaged')] };

    expect(kinds(movementsOfReversal(settled, now(0, { mended: 1 })))).toEqual([['shelf', 'out', 1]]);
  });

  it('journals back the losses the settlements left in the journal, and no others', () => {
    const lost = (journalledLost: number) => settledAs('written-off', { journalledLost });

    expect(lossUndoneBy({ settled: [lost(2), settledAs('restock', { journalledLost: -1 })] })).toEqual([
      { reason: 'return_reversed', bucket: 'carrier', direction: 'in', quantity: 1 },
    ]);
    expect(lossUndoneBy({ settled: [lost(1), settledAs('restock', { journalledLost: -1 })] })).toEqual([]);
    expect(lossUndoneBy({ settled: [lost(0)] })).toEqual([]);
  });

  it('moves nothing for units settled while nobody counted the product', () => {
    const uncounted = { isCounted: false, locationId: null };
    const settled = [settledAs('restock', uncounted), settledAs('damaged', uncounted)];

    expect(told(movementsOfReversal({ ...moved(0, 0), settled }, now(5)))).toEqual([]);
  });
});
