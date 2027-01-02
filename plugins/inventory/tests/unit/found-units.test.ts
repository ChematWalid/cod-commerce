import { describe, expect, it } from 'vitest';
import { foundUnitsOf } from '../../domain/found-units';
import { back, lineOf } from '../fakes/return-world';

describe('the missing units of a return that turned up since', () => {
  it.each([
    ['none while all are missing', { missingQty: 3 }, 0],
    ['those back on the shelf or damaged', { missingQty: 1, restockedQty: 3, damagedQty: 2 }, 2],
    ['none when they are written off', { missingQty: 0, writtenOffQty: 3 }, 0],
    ['those found after they were written off', { missingQty: 0, writtenOffQty: 1, restockedQty: 4 }, 2],
  ])('are %s', (_case, now, found) => {
    expect(foundUnitsOf([lineOf({ missingQty: 3 })], [back('1', now)])).toEqual(new Map([['42', found]]));
  });

  it('are told by variant, and not for one whose stock kept no figures', () => {
    const lines = [lineOf({ missingQty: 2 }), lineOf({ variantId: '43', missingQty: 2 })];

    expect(foundUnitsOf(lines, [back('1', { missingQty: 1 })])).toEqual(new Map([['42', 1]]));
    expect(foundUnitsOf(lines, [])).toEqual(new Map());
  });
});
