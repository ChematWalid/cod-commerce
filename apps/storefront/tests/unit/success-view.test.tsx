import { formatMessage, formatMoney } from '@cod/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LAST_ORDER_STORAGE_KEY } from '../../src/checkout/constants';
import { lastOrderOf, saveLastOrder } from '../../src/checkout/last-order';
import { SuccessView } from '../../src/views/success-view';

const LAST_ORDER = { id: 'mock-42', total: 5600, currency: 'DZD' };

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

  it.each([null, 'not json', '{"id":"<b>x</b>","total":-1,"currency":"DZD"}', '{"id":"1"}'])(
    'reads %s as no order',
    (text) => {
      expect(lastOrderOf(text)).toBeNull();
    },
  );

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
  it('shows the title, the order number and the amount to pay after an order', () => {
    // Act
    const html = renderToStaticMarkup(<SuccessView locale="en" lastOrder={LAST_ORDER} />);
    // Assert
    expect(html).toContain(formatMessage('en', 'success.title'));
    expect(html).toContain(formatMessage('en', 'success.orderNumber', { number: 'mock-42' }));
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
});
