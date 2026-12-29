import type { LineProblem } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { blockingLineOf, cartLineViews } from '../../src/cart/cart-lines';
import type { LiveQuoteSnapshot, LiveQuoteStatus } from '../../src/checkout/live-quote';
import { buildCartQuoteBody, type QuoteFormValues } from '../../src/checkout/quote-request';
import type { CartLine } from '../../src/client/cart-store';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const NO_DESTINATION: QuoteFormValues = { phone: '', provinceCode: null, commune: null, deliveryType: 'home' };
const CART: readonly CartLine[] = [
  { variantId: '6001', quantity: 2 },
  { variantId: '6002', quantity: 3 },
];
const LOWERED: readonly CartLine[] = [
  { variantId: '6001', quantity: 2 },
  { variantId: '6002', quantity: 1 },
];
const SECOND: LineProblem = { variantId: '6002', reason: 'too-few-left' };
const FIRST: LineProblem = { variantId: '6001', reason: 'sold-out' };

const bodyOf = (lines: readonly CartLine[]) => buildCartQuoteBody(NO_DESTINATION, lines, []);

const answered = (
  lines: readonly CartLine[],
  lineProblems: LineProblem[],
  status: LiveQuoteStatus = 'ready',
): LiveQuoteSnapshot => ({
  status,
  quote: publicQuoteFixture({ available: lineProblems.length === 0, lineProblems }),
  body: bodyOf(lines),
  receivedAt: 0,
  serverDate: null,
});

const blocking = (lines: readonly CartLine[], snapshot: LiveQuoteSnapshot) =>
  blockingLineOf(cartLineViews(lines, snapshot, 'Item'), snapshot, bodyOf(lines))?.key;

describe('the cart line that keeps the buyer from the checkout', () => {
  it('is none when the quote refuses no line', () => {
    expect(blocking(CART, answered(CART, []))).toBeUndefined();
  });

  it('is the refused line', () => {
    expect(blocking(CART, answered(CART, [SECOND]))).toBe('cart:6002');
  });

  it('is the first refused line of the cart, whatever order the quote names them in', () => {
    expect(blocking(CART, answered(CART, [SECOND, FIRST]))).toBe('cart:6001');
  });

  it('is none while the answer is for an older cart', () => {
    expect(blocking(LOWERED, answered(CART, [SECOND]))).toBeUndefined();
  });

  it.each(['loading', 'failed'] as const)(
    'is none while the quote is %s, even with an older refusal shown',
    (status) => {
      expect(blocking(CART, answered(CART, [SECOND], status))).toBeUndefined();
    },
  );

  it('is none before any quote', () => {
    const idle: LiveQuoteSnapshot = { status: 'idle', quote: null, body: null, receivedAt: null, serverDate: null };

    expect(blocking(CART, idle)).toBeUndefined();
  });

  it('is gone once the lowered cart is quoted clean', () => {
    expect(blocking(CART, answered(CART, [SECOND]))).toBe('cart:6002');
    expect(blocking(LOWERED, answered(LOWERED, []))).toBeUndefined();
  });
});
