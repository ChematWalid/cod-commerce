import { describe, expect, it } from 'vitest';
import { repricePreviewInputSchema } from '../../src/index';

describe('repricePreviewInputSchema (P4.S3 Task 7)', () => {
  it('accepts a cart of lines and add-ons to drop', () => {
    // Arrange
    const body = { cart: { lines: [{ variantId: '12', quantity: 3 }], removeAddonOfferIds: ['5'] } };

    // Act
    const parsed = repricePreviewInputSchema.safeParse(body);

    // Assert
    expect(parsed.success).toBe(true);
  });

  it('refuses a price, an empty cart and a missing cart', () => {
    // Arrange
    const priced = { cart: { lines: [{ variantId: '12', quantity: 3, unitPrice: 1 }] } };
    const extra = { cart: { lines: [{ variantId: '12', quantity: 3 }] }, expectedTotal: 1 };

    // Act
    const results = [priced, { cart: { lines: [] } }, {}, extra].map((body) =>
      repricePreviewInputSchema.safeParse(body),
    );

    // Assert
    expect(results.map((result) => result.success)).toEqual([false, false, false, false]);
  });
});
