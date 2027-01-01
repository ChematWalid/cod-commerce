import { storefrontCartQuoteBodySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { pricingRequestOf } from '../../infrastructure/offers-cart-pricing.adapter';

describe('pricingRequestOf', () => {
  it('sends the engine what is in a pack, and nothing for a plain line', () => {
    // Arrange
    const pack = { variantId: '90', quantity: 1, contents: [{ variantId: '31', quantity: 2 }] };
    const plain = { variantId: '7', quantity: 3 };

    // Act
    const request = pricingRequestOf(storefrontCartQuoteBodySchema.parse({ lines: [pack, plain] }));

    // Assert
    expect(request).toEqual({ channel: 'storefront', lines: [pack, plain], addons: [] });
  });
});
