import { describe, expect, it } from 'vitest';
import { stockUnitsOf } from '../../domain/stock-units';

describe('stockUnitsOf', () => {
  it('sums the lines of one variant and leaves out lines cancelled to zero', () => {
    const order = {
      lines: [
        { productVariantId: 20, quantity: 1 },
        { productVariantId: '3', quantity: 2 },
        { productVariantId: '20', quantity: 4 },
        { productVariantId: 7, quantity: 0 },
      ],
    };

    const units = stockUnitsOf(order);

    expect([...units]).toEqual([
      ['20', 5],
      ['3', 2],
    ]);
  });
});
