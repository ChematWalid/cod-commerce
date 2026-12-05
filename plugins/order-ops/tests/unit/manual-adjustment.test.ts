import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import {
  adjustedTotalsOf,
  assertDiscountWithinGoods,
  engineStoredTotalOf,
  quoteDiscountsWith,
} from '../../domain/edit/manual-adjustment';

const ENGINE = { subtotal: 5_000, discountTotal: 350, shipping: 600, total: 5_250 };

describe('the manual adjustment of an order total (D4303)', () => {
  it('takes the manual discounts off the engine total and keeps the engine shipping without an override', () => {
    // Act
    const totals = adjustedTotalsOf(ENGINE, { discount: 500, shippingOverride: null });

    // Assert
    expect(totals).toEqual({ goods: 5_000, shipping: 600, discounts: 850, total: 4_750 });
  });

  it('puts a typed shipping price in place of the quoted one', () => {
    // Act
    const totals = adjustedTotalsOf(ENGINE, { discount: 0, shippingOverride: 0 });

    // Assert
    expect(totals).toEqual({ goods: 5_000, shipping: 0, discounts: 350, total: 4_650 });
  });

  it('gives the manual discounts back to the stored total the engine compares with', () => {
    // Act
    const stored = engineStoredTotalOf(4_750, { discount: 500, shippingOverride: null });

    // Assert
    expect(stored).toBe(5_250);
  });

  it('refuses manual discounts above the goods after the engine discounts, and takes exactly that much', () => {
    // Act
    const above = () => {
      assertDiscountWithinGoods(ENGINE, { discount: 4_651, shippingOverride: null });
    };
    const exact = () => {
      assertDiscountWithinGoods(ENGINE, { discount: 4_650, shippingOverride: null });
    };

    // Assert
    expect(above).toThrow(expect.objectContaining({ code: C.MANUAL_DISCOUNT_EXCEEDS_GOODS }));
    expect(exact).not.toThrow();
  });

  it('stores the manual sum as one more quote discount, and the engine ones alone without any', () => {
    // Arrange
    const engine = JSON.stringify([{ amount: 350, offerId: '501' }]);

    // Act
    const [withManual, without] = [
      quoteDiscountsWith(engine, { discount: 500, shippingOverride: null }),
      quoteDiscountsWith(engine, { discount: 0, shippingOverride: null }),
    ];

    // Assert
    expect(JSON.parse(withManual)).toEqual([
      { amount: 350, offerId: '501' },
      { amount: 500, kind: 'manual' },
    ]);
    expect(without).toBe(engine);
  });
});
