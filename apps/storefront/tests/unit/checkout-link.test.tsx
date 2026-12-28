import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CheckoutLink } from '../../src/cart/checkout-link';
import { cartLineInfoId } from '../../src/cart/constants';

describe('the link from the cart to the checkout', () => {
  it('leads on while no line is refused', () => {
    expect(renderToStaticMarkup(<CheckoutLink label="Checkout" blockedBy={undefined} />)).toBe(
      '<a class="button" href="/checkout">Checkout</a>',
    );
  });

  it('stays a focusable link, marked disabled and described by the refused line', () => {
    const html = renderToStaticMarkup(<CheckoutLink label="Checkout" blockedBy="6002" />);

    expect(html).toContain('href="/checkout"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain(`aria-describedby="${cartLineInfoId('6002')}"`);
  });
});
