import { describe, expect, it } from 'vitest';
import { formatAmount, INT_COLUMN_MAX, pageCountOf, wholeNumberOf } from '../../src/index';

describe('formatAmount', () => {
  it.each([
    ['en', '12,500'],
    ['ar', '12.500'],
  ])('groups a whole amount with Latin digits in %s', (language, text) => {
    // Act
    const formatted = formatAmount(12_500, language);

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
