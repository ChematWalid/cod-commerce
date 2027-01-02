import { describe, expect, it } from 'vitest';
import { dueDaysOf, isPerOrder, isRecurring, nextDueDayOf, SCHEDULES } from '../../src/index';

describe('the days a cost falls due', () => {
  it('keeps the 31st after a shorter month', () => {
    expect(dueDaysOf('monthly', '2027-01-31', null, '2027-04-30')).toEqual([
      ...['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'],
    ]);
  });

  it('comes back to 29 February in the next leap year', () => {
    const days = dueDaysOf('yearly', '2028-02-29', null, '2032-12-31');

    expect(days).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  });

  it('goes on by seven days across the change of year', () => {
    expect(dueDaysOf('weekly', '2026-12-24', null, '2027-01-08')).toEqual(['2026-12-24', '2026-12-31', '2027-01-07']);
  });

  it('leaves out the days up to the one it is asked after', () => {
    expect(dueDaysOf('monthly', '2027-01-31', '2027-02-28', '2027-04-29')).toEqual(['2027-03-31']);
  });

  it('is one day for a cost that falls due once, and none before it', () => {
    expect(dueDaysOf('once', '2027-01-10', null, '2029-01-01')).toEqual(['2027-01-10']);
    expect(dueDaysOf('once', '2027-01-10', '2027-01-10', '2029-01-01')).toEqual([]);
    expect(dueDaysOf('once', '2027-01-10', null, '2027-01-09')).toEqual([]);
  });

  it('is never for a cost of each order', () => {
    expect(dueDaysOf('per-order', '2027-01-10', null, '2029-01-01')).toEqual([]);
    expect(nextDueDayOf('per-order', '2027-01-10', null)).toBeNull();
  });
});

describe('the next day a cost falls due', () => {
  it.each([
    ['monthly', null, '2027-01-31'],
    ['monthly', '2027-01-31', '2027-02-28'],
    ['monthly', '2027-02-28', '2027-03-31'],
    ['weekly', '2027-02-01', '2027-02-07'],
    ['once', null, '2027-01-31'],
    ['once', '2027-01-31', null],
  ] as const)('%s, after %s, is %s', (schedule, after, next) => {
    expect(nextDueDayOf(schedule, '2027-01-31', after)).toBe(next);
  });
});

describe('the schedules', () => {
  it('say which recur and which count on each order', () => {
    expect(SCHEDULES.filter(isRecurring)).toEqual(['weekly', 'monthly', 'yearly']);
    expect(SCHEDULES.filter(isPerOrder)).toEqual(['per-order']);
  });
});
