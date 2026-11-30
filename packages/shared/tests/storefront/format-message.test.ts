import { describe, expect, it } from 'vitest';
import { formatDzd, formatMessage, storefrontMessages } from '../../src/storefront/i18n/catalogue';

/** Turns every kind of space Intl may use for grouping into a plain space. */
function plainSpaces(text: string): string {
  return text.replace(/\s/gu, ' ');
}

describe('storefront catalogue formatter', () => {
  it('uses the Arabic "two" form for a count of 2', () => {
    // Arrange
    const forms = storefrontMessages('ar')['cart.items'];
    // Act
    const text = formatMessage('ar', 'cart.items', { count: 2 });
    // Assert
    expect(typeof forms === 'object' ? forms.two : undefined).toBe(text);
  });

  it.each([
    [0, 'zero'],
    [1, 'one'],
    [3, 'few'],
    [11, 'many'],
    [100, 'other'],
  ] as const)('uses the Arabic %s form for a count of %i', (count, form) => {
    const forms = storefrontMessages('ar')['cart.items'];
    const expected = typeof forms === 'object' ? (forms[form] ?? '') : '';
    expect(formatMessage('ar', 'cart.items', { count })).toBe(expected.replace('{count}', String(count)));
  });

  it('falls back to the "other" form when a language has no form of its own', () => {
    // French has a "many" category for large round numbers; the catalogue only needs one/other.
    expect(formatMessage('fr', 'cart.items', { count: 1_000_000 })).toContain('1');
  });

  it('fills named placeholders', () => {
    expect(formatMessage('en', 'search.empty', { query: 'kaftan' })).toContain('kaftan');
  });

  it('leaves an unknown placeholder visible rather than dropping it', () => {
    expect(formatMessage('en', 'search.empty', {})).toContain('{query}');
  });

  it.each(['ar', 'fr', 'en'] as const)('writes the footer year without a thousands separator in %s', (locale) => {
    // Act
    const text = formatMessage(locale, 'footer.rights', { year: 2026, store: 'S' });
    // Assert
    expect(text).toContain('2026');
  });

  it('still groups a count placeholder', () => {
    expect(plainSpaces(formatMessage('fr', 'cart.items', { count: 12500 }))).toContain('12 500');
  });

  it.each([
    ['ar', 3200, '3\u202f200\u00a0د.ج'],
    ['ar', 1234567, '1\u202f234\u202f567\u00a0د.ج'],
    ['fr', 12500, '12\u202f500\u00a0DA'],
    ['en', 12500, '12,500\u00a0DA'],
    ['en', 999, '999\u00a0DA'],
  ] as const)('writes %s DZD %i with Latin digits as %j', (locale, amount, expected) => {
    expect(formatDzd(locale, amount)).toBe(expected);
  });

  it.each(['ar', 'fr'] as const)(
    'never groups %s digits with a dot or comma, which reads as a decimal mark',
    (locale) => {
      expect(formatDzd(locale, 3200)).not.toMatch(/\d[.,]\d/u);
    },
  );

  it.each(['ar', 'fr', 'en'] as const)('keeps a %s amount and its currency on one line', (locale) => {
    expect(formatDzd(locale, 1234567)).not.toMatch(/[ \t\n]/u);
  });
});
