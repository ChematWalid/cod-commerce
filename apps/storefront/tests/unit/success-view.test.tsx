import { formatMessage, formatMoney } from '@cod/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LAST_ORDER_STORAGE_KEY } from '../../src/checkout/constants';
import { lastOrderOf, saveLastOrder } from '../../src/checkout/last-order';
import { SuccessView } from '../../src/views/success-view';

const LAST_ORDER = { status: 'placed', number: '#00000042', total: 5600, currency: 'DZD' } as const;

describe('last order', () => {
  it('saves the accepted order with the quote currency and reads it back', () => {
    // Arrange
    const items = new Map<string, string>();
    const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: items.set.bind(items) };
    // Act
    saveLastOrder(storage, LAST_ORDER);
    // Assert
    expect(lastOrderOf(items.get(LAST_ORDER_STORAGE_KEY) ?? null)).toEqual(LAST_ORDER);
  });

  it('reads back a held order without a number and a received submit', () => {
    const held = { status: 'placed', number: null, total: 5600, currency: 'DZD' };
    expect(lastOrderOf(JSON.stringify(held))).toEqual(held);
    expect(lastOrderOf('{"status":"received"}')).toEqual({ status: 'received' });
  });

  it.each([
    null,
    'not json',
    '{"status":"placed","number":"<b>x</b>","total":5600,"currency":"DZD"}',
    '{"status":"placed","number":"#1","total":-1,"currency":"DZD"}',
    '{"status":"placed","number":"#1"}',
    '{"id":"1","total":5600,"currency":"DZD"}',
    '{"status":"shipped"}',
  ])('reads %s as no order', (text) => {
    expect(lastOrderOf(text)).toBeNull();
  });

  it('keeps going when the browser refuses to save', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('quota', 'QuotaExceededError');
      },
    };
    expect(() => {
      saveLastOrder(storage, LAST_ORDER);
    }).not.toThrow();
    warn.mockRestore();
  });
});

describe('success view', () => {
  it('isolates the order number as left-to-right so Arabic keeps the # before the digits', () => {
    // Act
    const html = renderToStaticMarkup(<SuccessView locale="ar" lastOrder={LAST_ORDER} />);
    // Assert
    expect(html).toContain('\u2066#00000042\u2069');
  });

  it('shows the title, the order number and the amount to pay after an order', () => {
    // Act
    const html = renderToStaticMarkup(<SuccessView locale="en" lastOrder={LAST_ORDER} />);
    // Assert
    expect(html).toContain(formatMessage('en', 'success.title'));
    expect(html).toContain(formatMessage('en', 'success.orderNumber', { number: '\u2066#00000042\u2069' }));
    expect(html).toContain(formatMessage('en', 'checkout.codTotal', { total: formatMoney('en', 5600, 'DZD') }));
  });

  it('shows the generic thank-you on a direct visit', () => {
    // Act
    const html = renderToStaticMarkup(<SuccessView locale="ar" lastOrder={null} />);
    // Assert
    expect(html).toContain(formatMessage('ar', 'success.title'));
    expect(html).toContain(formatMessage('ar', 'success.body'));
    expect(html).not.toContain(formatMessage('ar', 'success.orderNumber', { number: '' }).trim());
  });

  it('shows the amount but no number for a held order', () => {
    const held = { status: 'placed', number: null, total: 5600, currency: 'DZD' } as const;
    const html = renderToStaticMarkup(<SuccessView locale="en" lastOrder={held} />);
    expect(html).not.toContain('data-testid="order-number"');
    expect(html).toContain(formatMessage('en', 'checkout.codTotal', { total: formatMoney('en', 5600, 'DZD') }));
  });

  it.each(['ar', 'fr', 'en'] as const)(
    'says in %s that a held order has no number yet and what comes next',
    (locale) => {
      const held = { status: 'placed', number: null, total: 5600, currency: 'DZD' } as const;
      const html = renderToStaticMarkup(<SuccessView locale={locale} lastOrder={held} />).replaceAll('&#x27;', "'");
      expect(html).toContain(formatMessage(locale, 'success.held'));
      expect(html).not.toContain(formatMessage(locale, 'success.body'));
    },
  );

  it('puts the message, but not the way back, in the success band', () => {
    const html = renderToStaticMarkup(<SuccessView locale="en" lastOrder={LAST_ORDER} />);
    const band = /<div class="success-notice">(.*?)<\/div>/.exec(html)?.[1];
    expect(band).toContain(formatMessage('en', 'success.body'));
    expect(band).not.toContain('<a');
  });

  it('says the confirmation follows for a received submit', () => {
    const html = renderToStaticMarkup(<SuccessView locale="fr" lastOrder={{ status: 'received' }} />);
    expect(html).toContain(formatMessage('fr', 'success.received'));
    expect(html).not.toContain(formatMessage('fr', 'success.body'));
  });

  it.each([
    ['a held order', { status: 'placed', number: null, total: 5600, currency: 'DZD' } as const],
    ['a received submit', { status: 'received' } as const],
  ])('titles %s as received, not placed (#344)', (_case, lastOrder) => {
    // Act
    const html = renderToStaticMarkup(<SuccessView locale="ar" lastOrder={lastOrder} />);
    // Assert
    expect(html).toContain(formatMessage('ar', 'success.receivedTitle'));
    expect(html).not.toContain(formatMessage('ar', 'success.title'));
  });

  it('gives the received title its own words in every storefront language', () => {
    for (const locale of ['ar', 'fr', 'en'] as const) {
      expect(formatMessage(locale, 'success.receivedTitle')).not.toBe(formatMessage(locale, 'success.title'));
    }
  });
});
