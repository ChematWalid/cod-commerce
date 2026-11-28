import { describe, expect, it } from 'vitest';
import { QuoteDiscountsInvalidError } from '../../domain/errors';
import { quoteDiscountAdjustment, serializeQuoteDiscounts } from '../../domain/quote-discounts';

describe('quoteDiscountAdjustment (ADR 0004 "Quote discounts")', () => {
  it('quote discounts action returns minus the sum', () => {
    // Arrange
    const raw = serializeQuoteDiscounts([
      { offerId: '1', kind: 'order_discount', amount: 300 },
      { offerId: '2', kind: 'order_discount', amount: 200, code: 'SAVE' },
    ]);

    // Act
    const adjustment = quoteDiscountAdjustment(raw);

    // Assert
    expect(adjustment).toBe(-500);
  });

  it('returns zero when the order carries no quote discounts', () => {
    // Act
    const absent = [quoteDiscountAdjustment(undefined), quoteDiscountAdjustment(null), quoteDiscountAdjustment('')];

    // Assert
    expect(absent).toEqual([0, 0, 0]);
  });

  it('refuses a stored value that is not a list of whole non-negative amounts', () => {
    // Arrange
    const broken = ['not json', '{"amount":5}', '[{"amount":-5}]', '[{"amount":2.5}]'];

    // Act
    const attempts = broken.map((raw) => () => quoteDiscountAdjustment(raw));

    // Assert
    for (const attempt of attempts) expect(attempt).toThrow(QuoteDiscountsInvalidError);
  });
});
