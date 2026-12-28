import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartPage, type CartPageLabels } from '../../src/cart/cart-page';
import { ErrorSummary } from '../../src/checkout/error-summary';
import type { CheckoutErrorKey } from '../../src/checkout/form-state';
import { lineProblemTextsOf } from '../../src/i18n/line-problem-texts';
import { shownOf } from '../../src/checkout/turnstile-frame';

const CART_LABELS: CartPageLabels = {
  empty: 'Your cart is empty.',
  continueShopping: 'Continue shopping',
  subtotal: 'Subtotal',
  lineFallback: 'Item',
  remove: 'Remove',
  quantity: 'Quantity',
  increase: 'More',
  decrease: 'Less',
  lineProblems: lineProblemTextsOf('en'),
};

describe('empty cart', () => {
  it('says the cart is empty and links back to the products, with no way to checkout', () => {
    // Act
    const html = renderToStaticMarkup(
      <CartPage locale="en" labels={CART_LABELS} assetBase="https://assets.invalid" priced checkoutLabel="Checkout" />,
    );
    // Assert
    expect(html).toContain('<div class="cart-empty"><p>Your cart is empty.</p>');
    expect(html).toContain('<a class="button" href="/products">Continue shopping</a>');
    expect(html).not.toContain('Checkout');
  });
});

describe('checkout error summary', () => {
  const messages = {
    'checkout.error.name.empty': 'Enter your full name',
    'checkout.error.wilaya.empty': 'Choose your wilaya',
  } as Readonly<Record<CheckoutErrorKey, string>>;

  it('lists the shown errors in the order of the fields, each linked to its field', () => {
    // Act
    const html = renderToStaticMarkup(
      <ErrorSummary
        title="Please check these fields"
        errors={{ wilaya: 'checkout.error.wilaya.empty', name: 'checkout.error.name.empty' }}
        messages={messages}
      />,
    );
    // Assert
    expect(html).toMatch(/href="#cod-name">Enter your full name<\/a>.*href="#cod-wilaya">Choose your wilaya<\/a>/);
    expect(html).toContain('aria-labelledby="cod-error-summary"');
  });

  it('shows nothing while no field shows an error', () => {
    expect(renderToStaticMarkup(<ErrorSummary title="t" errors={{}} messages={messages} />)).toBe('');
  });
});

describe('turnstile frame visibility', () => {
  const ORIGIN = 'https://challenge.example.test';
  const message = (origin: string, data: unknown) => new MessageEvent('message', { origin, data });

  it('reads whether the challenge page shows its widget', () => {
    expect(shownOf(message(ORIGIN, { type: 'cod-turnstile-shown', shown: true }), ORIGIN)).toBe(true);
    expect(shownOf(message(ORIGIN, { type: 'cod-turnstile-shown', shown: false }), ORIGIN)).toBe(false);
  });

  it('ignores other origins and other messages', () => {
    expect(shownOf(message('https://evil.test', { type: 'cod-turnstile-shown', shown: true }), ORIGIN)).toBeNull();
    expect(shownOf(message(ORIGIN, { type: 'cod-turnstile', token: 'x' }), ORIGIN)).toBeNull();
  });
});
