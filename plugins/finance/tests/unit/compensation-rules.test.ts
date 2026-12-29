import { describe, expect, it } from 'vitest';
import { compensationStandingOf, goodsCostOf } from '../../domain/dues/compensation';
import { COMPENSATION_STANDING_CASES } from '../fakes/compensation-standing-cases';

describe('where a compensation stands (D6332)', () => {
  it.each(COMPENSATION_STANDING_CASES)('%s', (_name, entries, expected) => {
    const rows = entries.map(({ kind, amount, correctsIndex }, index) => ({
      ...{ id: String(index), kind, amount },
      correctsId: correctsIndex === undefined ? null : String(correctsIndex),
    }));

    expect(compensationStandingOf(rows)).toEqual(expected);
  });
});

describe('the buy price of the goods in a lost parcel', () => {
  it.each([
    [
      'adds up what was sent',
      [
        [2, 1_000],
        [1, 500],
      ],
      2_500,
    ],
    [
      'is unknown when one price is',
      [
        [2, 1_000],
        [1, null],
      ],
      null,
    ],
    ['is unknown when nothing counts as sent, as after a cancelled order', [[0, 900]], null],
    ['is unknown when no goods are known', [], null],
    [
      'leaves out goods that were not sent',
      [
        [2, 1_000],
        [0, null],
      ],
      2_000,
    ],
  ] as const)('%s', (_case, goods, cost) => {
    expect(goodsCostOf(goods.map(([dispatchedQty, unitCost]) => ({ dispatchedQty, unitCost })))).toBe(cost);
  });
});
