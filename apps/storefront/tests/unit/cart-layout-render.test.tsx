import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartLineRow, type CartLineRowLabels } from '../../src/cart/cart-line-row';
import { cartLineInfoId } from '../../src/cart/constants';
import type { CartLineView } from '../../src/cart/cart-lines';
import { lineProblemTextsOf } from '../../src/i18n/line-problem-texts';
import { DiscountCode, type DiscountCodeLabels } from '../../src/checkout/discount-code';

const ROW_LABELS: CartLineRowLabels = {
  remove: 'Remove',
  quantity: 'Quantity',
  increase: 'More',
  decrease: 'Less',
  lineProblems: lineProblemTextsOf('en'),
};
const CODE_LABELS: DiscountCodeLabels = { code: 'Discount code', codeApply: 'Apply', codeRemove: 'Remove' };
const noop = (): void => undefined;

function rowHtml(line: Partial<CartLineView> = {}): string {
  const view: CartLineView = {
    variantId: '6001',
    quantity: 1,
    name: 'Wool Scarf',
    variantLabel: 'Red',
    image: null,
    totalPrice: 5000,
    problems: [],
    ...line,
  };
  return renderToStaticMarkup(
    <CartLineRow
      locale="en"
      line={view}
      currency="DZD"
      assetBase="https://assets.invalid"
      labels={ROW_LABELS}
      onQuantity={noop}
      onRemove={noop}
    />,
  );
}

describe('cart line row', () => {
  it('writes the product and the variant with the summary separator, not run together', () => {
    // Act
    const html = rowHtml();
    // Assert
    expect(html).toContain('<span class="cart-line-name">\u2068Wool Scarf\u2069 · \u2068Red\u2069</span>');
    expect(html).not.toContain('Wool ScarfRed');
  });

  it('groups the name, then the quantity, price and remove, so the theme can lay them in one row', () => {
    // Act
    const html = rowHtml();
    // Assert
    expect(html).toMatch(/<div class="cart-line-info"><span class="cart-line-name">/);
    expect(html).toMatch(/<div class="cart-line-actions"><div class="quantity"/);
  });

  it('names a refused line by its product and the reason, and lets it take the focus', () => {
    const id = cartLineInfoId('6001');

    expect(rowHtml({ problems: ['sold-out'] })).toContain(
      `<div class="cart-line-info" id="${id}" role="group" aria-labelledby="${id}" tabindex="-1">`,
    );
    expect(rowHtml()).not.toContain(id);
  });

  it('styles remove as a store button, not the browser default', () => {
    // Act
    const html = rowHtml();
    // Assert
    expect(html).toMatch(/<button type="button" class="button button-secondary cart-line-remove">Remove<\/button>/);
  });
});

describe('discount code field', () => {
  it('puts a store-styled apply button beside the code field, and styles each code remove', () => {
    // Act
    const html = renderToStaticMarkup(
      <DiscountCode locale="en" labels={CODE_LABELS} codes={['SAVE10']} quote={null} onChange={noop} />,
    );
    // Assert
    expect(html).toMatch(
      /<div class="discount-code-entry"><input id="cod-discount-code"[^>]*\/><button type="button" class="button discount-code-apply">Apply<\/button><\/div>/,
    );
    expect(html).toMatch(/<li[^>]*><span>SAVE10<\/span><button type="button" class="button button-secondary">Remove/);
  });
});
