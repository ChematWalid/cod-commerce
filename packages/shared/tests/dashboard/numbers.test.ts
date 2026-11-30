import { describe, expect, it } from 'vitest';
import { formatAmount } from '../../src/index';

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
