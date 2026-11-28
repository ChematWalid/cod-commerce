import type { Order, OrderItemPriceCalculationStrategy, ProductVariant, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { QuoteOrderItemPriceCalculationStrategy } from '../../infrastructure/vendure/quote-order-item-price.strategy';

const ctx = {} as RequestContext;
const order = {} as Order;
const variant = { listPrice: 2_900, listPriceIncludesTax: true } as ProductVariant;

describe('QuoteOrderItemPriceCalculationStrategy (ADR 0004)', () => {
  it('prices a line at its quoted unit price', async () => {
    // Arrange
    const strategy: OrderItemPriceCalculationStrategy = new QuoteOrderItemPriceCalculationStrategy();

    // Act
    const result = await strategy.calculateUnitPrice(ctx, variant, { quotedUnitPrice: 2_500 }, order, 2);

    // Assert
    expect(result).toEqual({ price: 2_500, priceIncludesTax: true });
  });

  it('price strategy falls back to list price without quotedUnitPrice', async () => {
    // Arrange
    const strategy: OrderItemPriceCalculationStrategy = new QuoteOrderItemPriceCalculationStrategy();

    // Act
    const absent = await strategy.calculateUnitPrice(ctx, variant, {}, order, 1);
    const nulled = await strategy.calculateUnitPrice(ctx, variant, { quotedUnitPrice: null }, order, 1);

    // Assert
    expect(absent).toEqual({ price: 2_900, priceIncludesTax: true });
    expect(nulled).toEqual({ price: 2_900, priceIncludesTax: true });
  });
});
