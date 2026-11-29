import type { PublicQuote, StorefrontCartQuoteBodyInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { LiveQuoteSnapshot } from '../../src/checkout/live-quote';
import { quotesDeliveryType, radioPrices } from '../../src/checkout/radio-prices';
import { quoteWithDelivery } from '../support/storefront-fixtures';

const priceOf = (quote: PublicQuote): string => String(quote.delivery.price);

function body(stopdesk: boolean): StorefrontCartQuoteBodyInput {
  return { lines: [{ variantId: '6001', quantity: 1 }], destination: { provinceCode: '16', stopdesk }, codes: [] };
}

function snapshot(stopdesk: boolean, price: number, receivedAt = 1): LiveQuoteSnapshot {
  return {
    status: 'ready',
    quote: quoteWithDelivery({ price }),
    body: body(stopdesk),
    receivedAt,
    serverDate: null,
  };
}

function loading(previous: LiveQuoteSnapshot): LiveQuoteSnapshot {
  return { ...previous, status: 'loading' };
}

describe('delivery radio prices', () => {
  it('puts each price on the radio of the method it was quoted for', () => {
    // Act
    const prices = radioPrices([snapshot(false, 600), snapshot(true, 400)], priceOf);
    // Assert
    expect(prices).toEqual({ home: '600', desk: '400' });
  });

  it('keeps each price on its own radio right after the buyer swaps the method', () => {
    // Arrange: the "selected" machine still holds the home quote while the desk one is debounced or in flight.
    const selected = loading(snapshot(false, 600));
    const other = loading(snapshot(true, 400));
    // Act
    const prices = radioPrices([selected, other], priceOf);
    // Assert
    expect(prices).toEqual({ home: '600', desk: '400' });
  });

  it('prefers the newer quote when both machines hold a price for the same method', () => {
    // Arrange
    const fresh = snapshot(true, 450, 20);
    const stale = snapshot(true, 400, 10);
    // Act
    const prices = radioPrices([stale, fresh], priceOf);
    // Assert
    expect(prices).toEqual({ home: null, desk: '450' });
  });

  it('shows no price for a quote without a destination or without a quote', () => {
    // Arrange
    const noPlace: LiveQuoteSnapshot = { ...snapshot(false, 600), body: { lines: [], codes: [] } };
    const idle: LiveQuoteSnapshot = { status: 'idle', quote: null, body: null, receivedAt: null, serverDate: null };
    // Act
    const prices = radioPrices([noPlace, idle], priceOf);
    // Assert
    expect(prices).toEqual({ home: null, desk: null });
  });
});

describe('quote method match', () => {
  it('matches a quote priced for the chosen method', () => {
    // Act / Assert
    expect(quotesDeliveryType(snapshot(true, 400), 'desk')).toBe(true);
    expect(quotesDeliveryType(snapshot(false, 600), 'home')).toBe(true);
  });

  it('does not match the previous method while the new one is still being quoted', () => {
    // Act / Assert
    expect(quotesDeliveryType(loading(snapshot(false, 600)), 'desk')).toBe(false);
  });

  it('matches a quote with no destination, whose amounts do not depend on the method', () => {
    // Arrange
    const noPlace: LiveQuoteSnapshot = { ...snapshot(false, 600), body: { lines: [], codes: [] } };
    // Act / Assert
    expect(quotesDeliveryType(noPlace, 'desk')).toBe(true);
  });
});
