import { describe, expect, it } from 'vitest';
import { BUSINESS_TIME_ZONE, dateTimeOf, dayOf, dayRangeIn, monthOf } from '../src/time';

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

  it('names the day and time the business reads, past UTC midnight', () => {
    // Arrange
    const at = new Date('2026-12-21T23:30:00.000Z');

    // Act / Assert
    expect(dayOf(at, BUSINESS_TIME_ZONE)).toBe('2026-12-22');
    expect(dateTimeOf(at, BUSINESS_TIME_ZONE)).toBe('2026-12-22 00:30');
  });

  it.each([
    ['2027-01-15', '2027-01-01', '2027-01-31'],
    ['2028-02-29', '2028-02-01', '2028-02-29'],
    ['2026-12-01', '2026-12-01', '2026-12-31'],
  ])('puts %s in the month from %s to %s', (day, first, last) => {
    expect(monthOf(day)).toEqual({ first, last });
  });
});
