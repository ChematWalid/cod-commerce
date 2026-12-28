import { describe, expect, it } from 'vitest';
import { cartLineViews, lineNamesOf, lineTitle } from '../../src/cart/cart-lines';
import type { CartLine } from '../../src/client/cart-store';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const FALLBACK = 'Item';
const DISPLAY = { productId: '5002', name: 'Wool Scarf', variantLabel: 'Red', image: 'b/1/s/1001/preview/scarf.jpg' };

describe('cart line views', () => {
  it('shows the line price from the quote line of the same variant', () => {
    // Arrange
    const lines: CartLine[] = [{ variantId: '6001', quantity: 2, display: DISPLAY }];
    const quote = publicQuoteFixture();
    // Act
    const [view] = cartLineViews(lines, quote, FALLBACK);
    // Assert
    expect(view).toEqual({
      variantId: '6001',
      quantity: 2,
      name: 'Wool Scarf',
      variantLabel: 'Red',
      image: 'b/1/s/1001/preview/scarf.jpg',
      totalPrice: 5000,
      problems: [],
    });
  });

  it('shows no price before a quote, or for a variant the quote does not price', () => {
    // Arrange
    const lines: CartLine[] = [{ variantId: '6009', quantity: 1 }];
    // Act
    const [beforeQuote] = cartLineViews(lines, null, FALLBACK);
    const [unpriced] = cartLineViews(lines, publicQuoteFixture(), FALLBACK);
    // Assert
    expect(beforeQuote?.totalPrice).toBeNull();
    expect(unpriced?.totalPrice).toBeNull();
  });

  it('never takes the price of a gift line of the same variant', () => {
    // Arrange
    const base = publicQuoteFixture();
    const gifts = base.lines.map((line) => ({ ...line, key: 'g1', giftOf: 'offer-1', totalPrice: 0 }));
    const quote = { ...base, lines: [...gifts, ...base.lines] };
    // Act
    const [view] = cartLineViews([{ variantId: '6001', quantity: 2 }], quote, FALLBACK);
    // Assert
    expect(view?.totalPrice).toBe(5000);
  });

  it('gives a line stored without a snapshot the fallback label and no image', () => {
    // Act
    const [view] = cartLineViews([{ variantId: '6001', quantity: 2 }], publicQuoteFixture(), FALLBACK);
    // Assert
    expect(view).toMatchObject({ name: FALLBACK, variantLabel: '', image: null, totalPrice: 5000 });
  });

  it('names each variant for the order summary, with the fallback for a line without a snapshot', () => {
    // Arrange
    const lines: CartLine[] = [
      { variantId: '6001', quantity: 1, display: DISPLAY },
      { variantId: '6002', quantity: 1, display: { ...DISPLAY, variantLabel: '' } },
      { variantId: '6003', quantity: 1 },
    ];
    // Act
    const names = lineNamesOf(lines, FALLBACK);
    // Assert
    expect(names).toEqual({
      '6001': '\u2068Wool Scarf\u2069 · \u2068Red\u2069',
      '6002': '\u2068Wool Scarf\u2069',
      '6003': `\u2068${FALLBACK}\u2069`,
    });
  });

  it('joins the product name and the variant label with the summary separator, or shows the name alone', () => {
    // Act
    const withVariant = lineTitle({ name: 'Wool Scarf', variantLabel: 'Red' });
    const withoutVariant = lineTitle({ name: 'Wool Scarf', variantLabel: '' });
    // Assert
    expect(withVariant).toBe('\u2068Wool Scarf\u2069 · \u2068Red\u2069');
    expect(withoutVariant).toBe('\u2068Wool Scarf\u2069');
  });
});
