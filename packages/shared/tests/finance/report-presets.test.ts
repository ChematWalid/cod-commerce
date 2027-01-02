import { expect, it } from 'vitest';
import { presetDaysOf, profitRangeQuerySchema, REPORT_PRESETS } from '../../src/index';

it('today is one day, and the last 7 days end with it', () => {
  expect(presetDaysOf('today', '2027-01-02')).toEqual({ from: '2027-01-02', to: '2027-01-02' });
  expect(presetDaysOf('last-7-days', '2027-01-02')).toEqual({ from: '2026-12-27', to: '2027-01-02' });
});

it('this month stops at today, and last month is whole, also across a year and a leap day', () => {
  expect(presetDaysOf('this-month', '2027-01-02')).toEqual({ from: '2027-01-01', to: '2027-01-02' });
  expect(presetDaysOf('last-month', '2027-01-02')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  expect(presetDaysOf('last-month', '2028-03-31')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
});

it('every preset is a range the report takes', () => {
  const ranges = REPORT_PRESETS.map((preset) => presetDaysOf(preset, '2027-01-02'));

  expect(ranges.map((range) => profitRangeQuerySchema.safeParse(range).success)).toEqual(ranges.map(() => true));
});
