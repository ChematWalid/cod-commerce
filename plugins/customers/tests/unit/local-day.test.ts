import { describe, expect, it } from 'vitest';
import { dayRangeIn } from '../../domain/local-day';

describe('local day bounds', () => {
  it("bounds Algiers days at the business's midnight, not UTC's", () => {
    // Arrange / Act
    const range = dayRangeIn('2026-12-01', '2026-12-02', 'Africa/Algiers');

    // Assert
    expect(range.from?.toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(range.before?.toISOString()).toBe('2026-12-02T23:00:00.000Z');
  });

  it('keeps a day across a daylight saving change whole', () => {
    // Arrange / Act
    const range = dayRangeIn('2026-03-29', '2026-03-29', 'Europe/Paris');

    // Assert
    expect(range.from?.toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(range.before?.toISOString()).toBe('2026-03-29T22:00:00.000Z');
  });

  it('leaves an open side open', () => {
    // Arrange / Act / Assert
    expect(dayRangeIn(undefined, undefined, 'Africa/Algiers')).toEqual({ from: undefined, before: undefined });
  });
});
