import { describe, expect, it } from 'vitest';
import { payableMonths } from '../src';

describe('payableMonths', () => {
  it('offers the current month and the eleven before it, across a new year', () => {
    const months = payableMonths('2027-01-31');

    expect(months).toHaveLength(12);
    expect(months.slice(0, 3)).toEqual(['2027-01', '2026-12', '2026-11']);
    expect(months.at(-1)).toBe('2026-02');
  });
});
