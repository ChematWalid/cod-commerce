import { describe, expect, it } from 'vitest';
import { correctionOf } from '../../domain/entry-correction';
import { countsAt, wholeCounts } from '../fakes/bucket-counts';

const MAIN = '5';
const DEPOT = '8';
const entry = { quantity: 100, locationId: MAIN, shelfCounts: 2 };
const counts = wholeCounts(2);
const moving = (direction: 'in' | 'out', quantity: number) => ({
  ...{ reason: 'entry_corrected', bucket: 'shelf', direction, quantity },
});
const LEFT_ALONE = { reason: 'entry_corrected', bucket: 'shelf', direction: 'none', quantity: 0 };

describe('correcting a stock entry to the units that really came', () => {
  it.each([
    ['fewer', { corrected: 0, units: 10 }, moving('out', 90), -90],
    ['more', { corrected: 0, units: 120 }, moving('in', 20), 20],
    ['none', { corrected: 0, units: 0 }, moving('out', 100), -100],
    ['more than an earlier correction said', { corrected: -90, units: 12 }, moving('in', 2), 2],
  ] as const)('moves the difference to what stands: %s', (_case, typed, movement, correctedUnits) => {
    expect(correctionOf({ entry, counts, ...typed })).toEqual({ movement, correctedUnits });
  });

  it.each([
    [0, 100],
    [-90, 10],
  ])('changes nothing when what stands is typed again (corrected by %d, typed %d)', (corrected, units) => {
    expect(correctionOf({ entry, corrected, units, counts })).toBeNull();
  });

  it.each([
    ['its location was counted since', countsAt({ [MAIN]: 3 })],
    ['every location was counted since', wholeCounts(3)],
    ['the variant is no longer counted', null],
  ])('leaves the shelf alone and corrects the purchase when %s', (_case, since) => {
    expect(correctionOf({ entry, corrected: 0, units: 10, counts: since })).toEqual({
      movement: LEFT_ALONE,
      correctedUnits: -90,
    });
  });

  it('takes the units off when only another location was counted since', () => {
    expect(correctionOf({ entry, corrected: 0, units: 10, counts: countsAt({ [DEPOT]: 3 }) })).toEqual({
      movement: moving('out', 90),
      correctedUnits: -90,
    });
  });
});
