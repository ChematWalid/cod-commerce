import { readFileSync } from 'node:fs';
import { formatMessage, formatMoney, type Section, type StorefrontLocale } from '@cod/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COD_FORM_ID } from '../../src/checkout/constants';
import { OrderSummary, type OrderSummaryLabels } from '../../src/checkout/order-summary';
import { InPageCheckout } from '../../src/theme/sections/in-page-checkout';
import type { ThemePageData } from '../../src/theme/section-props';
import { productFixture, publicQuoteFixture, quoteWithDelivery, storeFixture } from '../support/storefront-fixtures';

const SUMMARY_LABELS: OrderSummaryLabels = {
  summary: 'Order summary',
  subtotal: 'Subtotal',
  discount: 'Discount',
  delivery: 'Delivery',
  deliveryFree: 'Free',
  total: 'Total',
};

function summaryHtml(locale: StorefrontLocale, quote = publicQuoteFixture()): string {
  return renderToStaticMarkup(
    <OrderSummary locale={locale} quote={quote} labels={SUMMARY_LABELS} lineNames={{ '6001': 'Wool Scarf' }} />,
  );
}

function textOf(html: string, testId: string): string {
  return new RegExp(`data-testid="${testId}"[^>]*>([^<]*)<`).exec(html)?.[1] ?? '';
}

function section(settings: Section['settings'] = {}): Section {
  return { id: 'checkout', type: 'in-page-checkout', settings };
}

function renderCheckout(data: Partial<ThemePageData>, settings: Section['settings'] = {}): string {
  const page: ThemePageData = { locale: 'en', store: storeFixture(), year: 2026, product: productFixture(), ...data };
  return renderToStaticMarkup(<InPageCheckout section={section(settings)} data={page} />);
}

describe('order summary', () => {
  it('shows the quote total formatted in the quote currency, with no arithmetic of its own', () => {
    // Arrange
    const quote = publicQuoteFixture({ total: 123_456, subtotal: 1, currency: 'DZD' });
    // Act
    const html = summaryHtml('ar', quote);
    // Assert
    expect(textOf(html, 'summary-total')).toBe(formatMoney('ar', 123_456, 'DZD'));
    expect(textOf(html, 'summary-subtotal')).toBe(formatMoney('ar', 1, 'DZD'));
  });

  it('writes an unknown currency with its code, from the quote', () => {
    // Act
    const html = summaryHtml('en', publicQuoteFixture({ currency: 'EUR', total: 50 }));
    // Assert
    expect(textOf(html, 'summary-total')).toBe(formatMoney('en', 50, 'EUR'));
  });

  it('shows the line totals, the delivery price, the nudge and the cash-on-delivery total', () => {
    // Arrange
    const nudge = {
      type: 'next_tier',
      offerId: '7300000000000000001',
      units: 1,
      tierQuantity: 3,
      saving: 300,
    } as const;
    // Act
    const html = summaryHtml('en', publicQuoteFixture({ nudge }));
    // Assert
    expect(html).toContain('Wool Scarf');
    expect(html).toContain(formatMoney('en', 5000, 'DZD'));
    expect(textOf(html, 'summary-delivery')).toBe(formatMoney('en', 600, 'DZD'));
    expect(html).toContain(formatMessage('en', 'checkout.nudge', { count: 1, saving: formatMoney('en', 300, 'DZD') }));
    expect(html).toContain(formatMessage('en', 'checkout.codTotal', { total: formatMoney('en', 5600, 'DZD') }));
  });

  it('hides the delivery and totals while the quote was priced for the other method', () => {
    // Act
    const html = renderToStaticMarkup(
      <OrderSummary
        locale="en"
        quote={publicQuoteFixture()}
        labels={SUMMARY_LABELS}
        lineNames={{ '6001': 'Wool Scarf' }}
        methodPending
      />,
    );
    // Assert
    expect(textOf(html, 'summary-subtotal')).toBe(formatMoney('en', 5000, 'DZD'));
    expect(html).not.toContain('summary-delivery');
    expect(html).not.toContain('summary-total');
    expect(html).not.toContain(formatMoney('en', 5600, 'DZD'));
  });

  it('hides the delivery, the total and the amount to pay when the quote refuses the order', () => {
    // Act
    const html = renderToStaticMarkup(
      <OrderSummary
        locale="en"
        quote={publicQuoteFixture()}
        labels={SUMMARY_LABELS}
        lineNames={{ '6001': 'Wool Scarf' }}
        refused
      />,
    );
    // Assert
    expect(textOf(html, 'summary-subtotal')).toBe(formatMoney('en', 5000, 'DZD'));
    expect(html).not.toContain('summary-delivery');
    expect(html).not.toContain('summary-total');
    expect(html).not.toContain('summary-cod');
  });

  it('says free delivery when the quote delivers for nothing', () => {
    // Act
    const html = summaryHtml('en', quoteWithDelivery({ freeShipping: true, price: 0 }));
    // Assert
    expect(textOf(html, 'summary-delivery')).toBe('Free');
  });

  it('shows the discount total only when the quote has one', () => {
    // Act
    const without = summaryHtml('en');
    const withDiscount = summaryHtml('en', publicQuoteFixture({ discountTotal: 400 }));
    // Assert
    expect(without).not.toContain('summary-discount');
    expect(textOf(withDiscount, 'summary-discount')).toContain(formatMoney('en', 400, 'DZD'));
  });
});

describe('in-page checkout on the product page', () => {
  it('renders the cod form with the fields, delivery choice and a submit that waits for a quote', () => {
    // Act
    const html = renderCheckout({});
    // Assert
    expect(html).toContain(`id="${COD_FORM_ID}"`);
    expect(html).toContain('Full name');
    expect(html).toContain('Phone number');
    expect(html).toContain('Wilaya');
    expect(html).toContain('Commune');
    expect(html).toContain('Home delivery');
    expect(html).toContain('Desk pickup');
    expect(html).toMatch(/<button type="submit" class="button" aria-busy="false">/);
    expect(html).not.toContain('order-form-shell');
  });

  it('starts on the section default delivery type and shows the note only when the section asks', () => {
    // Act
    const desk = renderCheckout({}, { defaultDeliveryType: 'desk', showNote: true });
    const plain = renderCheckout({});
    // Assert
    expect(desk).toMatch(/<input type="radio"[^>]*checked=""[^>]*value="desk"/);
    expect(plain).toMatch(/<input type="radio"[^>]*checked=""[^>]*value="home"/);
    expect(desk).toContain('data-field="note"');
    expect(plain).not.toContain('data-field="note"');
  });

  it('shows the address only when the store asks for it', () => {
    // Act
    const withAddress = renderCheckout({ store: storeFixture({ showAddressField: true }) });
    const without = renderCheckout({ store: storeFixture({ showAddressField: false }) });
    // Assert
    expect(withAddress).toContain('data-field="address"');
    expect(without).not.toContain('data-field="address"');
  });

  it('writes the labels in the store language', () => {
    // Act
    const html = renderCheckout({ locale: 'ar' });
    // Assert
    expect(html).toContain(formatMessage('ar', 'checkout.name'));
    expect(html).toContain(formatMessage('ar', 'checkout.home'));
  });

  it('uses no inline style, so the theme logical properties lay it out in both directions', () => {
    // Act
    const html = renderCheckout({ locale: 'ar' }) + summaryHtml('ar');
    const css = ['tokens', 'layout', 'catalog', 'checkout']
      .map((name) => readFileSync(new URL(`../../src/theme/styles/${name}.css`, import.meta.url), 'utf8'))
      .join('\n');
    // Assert
    expect(html).not.toContain('style=');
    expect(css).not.toMatch(/(margin|padding|border)-(left|right)|[^-](left|right)\s*:|text-align:\s*(left|right)/);
    expect(css).toContain('.cod-form');
  });
});
