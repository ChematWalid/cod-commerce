import type { AgreedLine, PackedUnits } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  type HeldUnits,
  keptLinesOf,
  lowestAgreedOf,
  mayKeep,
  NOTHING_HELD,
  type UnsoldState,
} from '../../domain/kept-lines';

const RED: PackedUnits[] = [{ variantId: '31', quantity: 1 }];
const BLUE: PackedUnits[] = [{ variantId: '32', quantity: 1 }];

const aHeld = (variantId: string, quantity: number, agreedPrice = 1_500, contents: PackedUnits[] | null = null) =>
  ({ variantId, productId: `7${variantId}`, quantity, agreedPrice, contents }) satisfies AgreedLine;
const wanted = (variantId: string, quantity: number, contents: PackedUnits[] | null = null) => ({
  variantId,
  quantity,
  contents,
});

describe('mayKeep', () => {
  it.each<readonly [UnsoldState, string, HeldUnits, number, boolean]>([
    ['withdrawn', 'unchanged', { own: 2, merged: 0 }, 2, true],
    ['withdrawn', 'fewer', { own: 2, merged: 0 }, 1, true],
    ['withdrawn', 'more', { own: 2, merged: 0 }, 3, false],
    ['withdrawn', 'added', { own: 0, merged: 0 }, 1, false],
    ['withdrawn', 'both orders of a merge', { own: 1, merged: 2 }, 3, true],
    ['withdrawn', 'more than both orders of a merge', { own: 1, merged: 2 }, 4, false],
    ['gone', 'unchanged', { own: 2, merged: 0 }, 2, true],
    ['gone', 'fewer', { own: 2, merged: 0 }, 1, false],
    ['gone', 'more', { own: 2, merged: 0 }, 3, false],
    ['gone', 'added', { own: 0, merged: 0 }, 1, false],
    ['gone', 'both orders of a merge', { own: 1, merged: 1 }, 2, false],
    ['gone', 'only the kept order of a merge', { own: 1, merged: 0 }, 1, true],
    ['gone', 'only the merged order', { own: 0, merged: 1 }, 1, false],
  ])('%s, %s: %o, %i wanted', (state, ...[, held, quantity, answer]) => {
    expect(mayKeep(state, held, quantity)).toBe(answer);
  });
});

describe('keptLinesOf', () => {
  it('leaves a product on sale to the prices of today', () => {
    const isKept = keptLinesOf([wanted('11', 1)], { ...NOTHING_HELD, own: [aHeld('11', 1)] }, new Map());

    expect(isKept(wanted('11', 1))).toBe(false);
  });

  it('counts the same line sent twice as one', () => {
    const cart = [wanted('11', 1), wanted('11', 1)];

    const isKept = keptLinesOf(cart, { ...NOTHING_HELD, own: [aHeld('11', 1)] }, new Map([['11', 'withdrawn']]));

    expect(cart.map(isKept)).toEqual([false, false]);
  });

  it('judges each choice of a pack apart, by the worst of the pack and its products', () => {
    const cart = [wanted('90', 1, RED), wanted('90', 1, BLUE)];
    const own = [aHeld('90', 2, 2_400, RED), aHeld('90', 2, 2_400, BLUE)];
    const isKept = keptLinesOf(
      cart,
      { ...NOTHING_HELD, own },
      new Map([
        ['90', 'withdrawn'],
        ['32', 'gone'],
      ]),
    );

    expect(cart.map(isKept)).toEqual([true, false]);
  });
});

describe('lowestAgreedOf', () => {
  it('takes the lower price when two merged orders agreed different ones', () => {
    const lowest = lowestAgreedOf({ ...NOTHING_HELD, own: [aHeld('11', 1, 1_700)], merged: [aHeld('11', 1, 1_500)] });

    expect(lowest.get('11')?.agreedPrice).toBe(1_500);
  });
});
