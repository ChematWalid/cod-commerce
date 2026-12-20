import { describe, expect, it } from 'vitest';
import { type CopiedLine, duplicateCartOf } from '../../domain/duplicate';

const line = (variantId: string, quantity: number, kind: CopiedLine['kind']): CopiedLine => ({
  variantId,
  productId: `p${variantId}`,
  quantity,
  kind,
});

describe('the cart a duplicate starts from (D4110)', () => {
  it('folds a gift line back into its variant, so the offer can split it again', () => {
    // Act
    const items = duplicateCartOf([line('7', 2, 'cart'), line('7', 1, 'gift')]);

    // Assert
    expect(items).toEqual([{ variantId: '7', productId: 'p7', quantity: 3 }]);
  });

  it('drops add-on lines and reads a line with no kind as a cart line, keeping the first order', () => {
    // Act
    const items = duplicateCartOf([
      line('9', 1, null),
      line('7', 2, 'cart'),
      line('5', 1, 'addon'),
      line('9', 1, 'gift'),
    ]);

    // Assert
    expect(items).toEqual([
      { variantId: '9', productId: 'p9', quantity: 2 },
      { variantId: '7', productId: 'p7', quantity: 2 },
    ]);
  });
});
