import { describe, expect, it } from 'vitest';
import {
  currencySign,
  formatAmount,
  formatDzdAmount,
  intlLocaleOf,
  INT_COLUMN_MAX,
  pageCountOf,
  wholeNumberOf,
} from '../../src/index';

describe('formatAmount', () => {
  it.each([
    ['en', '12,500'],
    ['ar', '12\u202f500'],
    ['ar-DZ', '12\u202f500'],
  ])('groups a whole amount with Latin digits as the storefront writes it in %s', (language, text) => {
    // Act
    const formatted = formatAmount(12_500, language);

    // Assert
    expect(formatted).toBe(text);
  });
});

describe('currencySign', () => {
  it.each(['ar', 'ar-DZ', 'en'])('is what an amount ends with in %s', (language) => {
    expect(formatDzdAmount(500, language)).toBe(`500\u00a0${currencySign(language)}`);
  });
});

describe('intlLocaleOf', () => {
  it.each([
    ['ar', 'ar-DZ'],
    ['ar-DZ', 'ar-DZ'],
    ['en', 'en'],
  ])('reads how %s is written from the number formats', (language, tag) => {
    expect(intlLocaleOf(language)).toBe(tag);
  });
});

describe('formatDzdAmount', () => {
  it.each([
    ['en', '12,500\u00a0DA'],
    ['ar', '12\u202f500\u00a0د.ج'],
  ])('writes a DZD amount with its currency on one line in %s', (language, text) => {
    // Act
    const formatted = formatDzdAmount(12_500, language);

    // Assert
    expect(formatted).toBe(text);
  });
});

describe('wholeNumberOf', () => {
  it('reads a trimmed whole number, and an empty field as null', () => {
    expect([wholeNumberOf(' 12 '), wholeNumberOf(''), wholeNumberOf('   ')]).toEqual([12, null, null]);
  });

  it('refuses text that is not a whole number', () => {
    // Arrange
    const texts = ['1.5', '-3', '12a', '\u0661\u0662', '1e3'];

    // Act
    const values = texts.map((text) => wholeNumberOf(text));

    // Assert
    expect(values).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('refuses a number over the integer column cap, or over a given max', () => {
    // Arrange
    const overCap = String(INT_COLUMN_MAX + 1);

    // Act
    const values = [wholeNumberOf(String(INT_COLUMN_MAX)), wholeNumberOf(overCap), wholeNumberOf('11', 10)];

    // Assert
    expect(values).toEqual([INT_COLUMN_MAX, undefined, undefined]);
  });
});

describe('pageCountOf', () => {
  it.each([
    [0, 1],
    [1, 1],
    [20, 1],
    [21, 2],
  ])('counts %i rows of 20 a page as %i pages', (total, pages) => {
    expect(pageCountOf(total, 20)).toBe(pages);
  });
});
