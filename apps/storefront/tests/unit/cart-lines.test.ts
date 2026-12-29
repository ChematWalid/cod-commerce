import { type LineProblem, quoteLineOf } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { cartLineViews, isToChooseAgain, lineNamesOf, lineTitle } from '../../src/cart/cart-lines';
import { packedLinesOf } from '../../src/cart/packed-list';
import type { CartLine } from '../../src/client/cart-store';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const FALLBACK = 'Item';
const QUOTED = { quote: publicQuoteFixture(), body: null };
const DISPLAY = { productId: '5002', name: 'Wool Scarf', variantLabel: 'Red', image: 'b/1/s/1001/preview/scarf.jpg' };

describe('cart line views', () => {
  it('shows the line price from the quote line of the same variant', () => {
    // Arrange
    const lines: CartLine[] = [{ variantId: '6001', quantity: 2, display: DISPLAY }];
    const quote = publicQuoteFixture();
    // Act
    const [view] = cartLineViews(lines, { quote, body: null }, FALLBACK);
    // Assert
    expect(view).toEqual({
      key: 'cart:6001',
      variantId: '6001',
      quantity: 2,
      name: 'Wool Scarf',
      variantLabel: 'Red',
      image: 'b/1/s/1001/preview/scarf.jpg',
      packed: [],
      totalPrice: 5000,
      eachPrice: null,
      problems: [],
    });
  });

  it('shows no price before a quote, or for a variant the quote does not price', () => {
    // Arrange
    const lines: CartLine[] = [{ variantId: '6009', quantity: 1 }];
    // Act
    const [beforeQuote] = cartLineViews(lines, { quote: null, body: null }, FALLBACK);
    const [unpriced] = cartLineViews(lines, QUOTED, FALLBACK);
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
    const [view] = cartLineViews([{ variantId: '6001', quantity: 2 }], { quote, body: null }, FALLBACK);
    // Assert
    expect(view?.totalPrice).toBe(5000);
  });

  it('gives a line stored without a snapshot the fallback label and no image', () => {
    // Act
    const [view] = cartLineViews([{ variantId: '6001', quantity: 2 }], QUOTED, FALLBACK);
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

describe('two packs of one variant with different contents', () => {
  const pack = (variantId: string, quantity = 1): CartLine => ({
    ...{ variantId: '6001', quantity },
    contents: [{ variantId, quantity: 2 }],
  });
  const lines = [pack('71'), pack('72')];
  const body = { lines: lines.map(quoteLineOf) };
  const refused = (problem: LineProblem) => ({ quote: publicQuoteFixture({ lineProblems: [problem] }), body });

  it('shows on each what one costs, since the quote prices them together', () => {
    const views = cartLineViews(lines, { quote: publicQuoteFixture(), body }, FALLBACK);

    expect(views.map(({ totalPrice, eachPrice }) => ({ totalPrice, eachPrice }))).toEqual([
      { totalPrice: null, eachPrice: 2500 },
      { totalPrice: null, eachPrice: 2500 },
    ]);
  });

  it('shows no price on either when the quote gives some of them free', () => {
    const [bought] = publicQuoteFixture().lines;
    if (bought === undefined) throw new Error('the fixture prices a line');
    const free = { ...bought, unitPrice: 0, totalPrice: 0, giftOf: '9' };
    const quote = publicQuoteFixture({ lines: [bought, free] });

    const views = cartLineViews(lines, { quote, body }, FALLBACK);

    expect(views.map(({ totalPrice, eachPrice }) => [totalPrice, eachPrice])).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it('asks again only on the line the server names', () => {
    const quoted = refused({ variantId: '6001', reason: 'pack-changed', line: 1 });

    expect(cartLineViews(lines, quoted, FALLBACK).map(isToChooseAgain)).toEqual([false, true]);
  });

  it('asks no more once that line is chosen again, even before the next quote', () => {
    const quoted = refused({ variantId: '6001', reason: 'pack-changed', line: 1 });

    expect(cartLineViews([pack('71'), pack('74')], quoted, FALLBACK).map(isToChooseAgain)).toEqual([false, false]);
  });

  it('shows a reason that names no line on every line of the variant, and asks for no choice', () => {
    const views = cartLineViews(lines, refused({ variantId: '6001', reason: 'sold-out' }), FALLBACK);

    expect(views.map(({ problems }) => problems)).toEqual([['sold-out'], ['sold-out']]);
    expect(views.some(isToChooseAgain)).toBe(false);
  });

  it('lists the contents of each under one summary line, with how many packs hold them', () => {
    const packed = (label: string) => [{ name: 'Cap', variantLabel: label, quantity: 2 }];
    const both = [
      { ...pack('71', 3), packed: packed('Red') },
      { ...pack('72'), packed: packed('Blue') },
    ];

    expect(packedLinesOf(both)).toEqual({
      '6001': [
        { packed: packed('Red'), packs: 3 },
        { packed: packed('Blue'), packs: 1 },
      ],
    });
    expect(packedLinesOf(both.slice(1))).toEqual({ '6001': [{ packed: packed('Blue') }] });
  });
});
