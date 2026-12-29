import {
  formatNumber,
  LINE_PROBLEM_REASONS,
  type LineProblem,
  MAX_ORDER_PACKED_PRODUCTS,
  MAX_ORDER_UNITS,
  type StorefrontLocale,
} from '@cod/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartLineRow } from '../../src/cart/cart-line-row';
import { cartLineViews } from '../../src/cart/cart-lines';
import { codFormLabelsOf } from '../../src/checkout/cod-form-labels';
import { COD_FORM_ID } from '../../src/checkout/constants';
import { LineProblemsNotice } from '../../src/checkout/line-problems-notice';
import { lineProblemTextsOf } from '../../src/i18n/line-problem-texts';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const LOCALES = ['ar', 'fr', 'en'] as const;
const NAMES = { '6001': 'Shirt · Medium', '6002': 'Lamp' };

const noticeHtml = (locale: StorefrontLocale, problems: readonly LineProblem[]) =>
  renderToStaticMarkup(
    <LineProblemsNotice
      problems={problems}
      lineNames={NAMES}
      texts={lineProblemTextsOf(locale)}
      fallback={codFormLabelsOf(locale).notices.unavailable}
      takesFocus={{ current: false }}
    />,
  ).replaceAll('&#x27;', "'");

const textOf = (locale: StorefrontLocale, reason: LineProblem['reason']) => lineProblemTextsOf(locale)[reason];

describe('the text of an order too large', () => {
  it.each(LOCALES)('names the limit the server checks, in %s', (locale) => {
    expect(textOf(locale, 'too-many-units')).toContain(formatNumber(locale, MAX_ORDER_UNITS));
    expect(textOf(locale, 'too-many-products')).toContain(formatNumber(locale, MAX_ORDER_PACKED_PRODUCTS));
  });
});

describe('the notice in place of the order form', () => {
  it.each(LOCALES)('names each line and says why in a paragraph of its own, in %s', (locale) => {
    const html = noticeHtml(locale, [
      { variantId: '6001', reason: 'sold-out' },
      { variantId: '6002', reason: 'too-few-left' },
    ]);

    expect(html).toContain(`<strong>Shirt · Medium</strong><p>${textOf(locale, 'sold-out')}</p>`);
    expect(html).toContain(`<strong>Lamp</strong><p>${textOf(locale, 'too-few-left')}</p>`);
    expect(html).toContain(`id="${COD_FORM_ID}"`);
    expect(html).toContain('role="alert"');
  });

  it('shows two problems of one variant', () => {
    const html = noticeHtml('en', [
      { variantId: '6001', reason: 'sold-out' },
      { variantId: '6001', reason: 'not-available' },
    ]);

    expect(html.match(/<li>/g)).toHaveLength(2);
  });

  it('still says something when an older server names no line', () => {
    expect(noticeHtml('en', [])).toContain(textOf('en', 'not-available'));
  });
});

describe('a cart line that cannot be ordered', () => {
  const lines = [
    { variantId: '6001', quantity: 2 },
    { variantId: '6002', quantity: 1 },
  ];

  it.each(LINE_PROBLEM_REASONS)('says why under its name, and only there: %s', (reason) => {
    const quote = publicQuoteFixture({ available: false, lineProblems: [{ variantId: '6001', reason }] });
    const views = cartLineViews(lines, { quote, body: null }, 'Item');
    const [refused = '', fine = ''] = views.map((line) =>
      renderToStaticMarkup(
        <CartLineRow
          locale="en"
          line={line}
          currency="DZD"
          assetBase="https://assets.invalid"
          labels={{
            remove: 'Remove',
            quantity: 'Quantity',
            increase: 'More',
            decrease: 'Less',
            lineProblems: lineProblemTextsOf('en'),
          }}
          onQuantity={() => undefined}
          onRemove={() => undefined}
          onChooseAgain={() => undefined}
        />,
      ).replaceAll('&#x27;', "'"),
    );

    expect(refused).toContain(textOf('en', reason));
    expect(fine).not.toContain('checkout-notice');
  });
});
