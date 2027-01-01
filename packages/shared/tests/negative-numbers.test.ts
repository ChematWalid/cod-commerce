import { describe, expect, it } from 'vitest';
import { formatDzdAmount } from '../src/dashboard/numbers';
import { formatNumber } from '../src/storefront/i18n/catalogue';

describe('negative amounts', () => {
  it('keeps the minus sign before the digits inside Arabic text', () => {
    expect(formatDzdAmount(-582, 'ar')).toMatch(/^\u2066\P{Nd}*582\u2069\u00a0/u);
  });

  it('adds nothing to a left-to-right or a positive number', () => {
    expect(formatNumber('en', -582)).toBe('-582');
    expect(formatNumber('ar', 582)).toBe('582');
  });
});
