import { describe, expect, it } from 'vitest';
import { unitsPerVariant } from '../../src/orders/units-per-variant';

describe('unitsPerVariant', () => {
  it('sums the lines of one variant and leaves out lines cancelled to zero', () => {
    const units = unitsPerVariant([
      { variantId: '20', quantity: 1 },
      { variantId: '3', quantity: 2 },
      { variantId: '20', quantity: 4 },
      { variantId: '7', quantity: 0 },
    ]);

    expect([...units]).toEqual([
      ['20', 5],
      ['3', 2],
    ]);
  });

  it('nets the units one line gives up against those another line of the variant takes', () => {
    const units = unitsPerVariant([
      { variantId: '20', quantity: -1 },
      { variantId: '20', quantity: 3 },
      { variantId: '3', quantity: -2 },
      { variantId: '3', quantity: 2 },
    ]);

    expect([...units]).toEqual([['20', 2]]);
  });
});
