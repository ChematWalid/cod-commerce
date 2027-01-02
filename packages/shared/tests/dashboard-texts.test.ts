import { expect, it } from 'vitest';
import { localMinuteOf, separatorOf } from '../src';

it('lists names with the comma of the language', () => {
  expect(['ar', 'ar-DZ', 'en'].map(separatorOf)).toEqual(['، ', '، ', ', ']);
});

it('writes a moment as a date and time field takes it', () => {
  expect(localMinuteOf(new Date(2026, 0, 5, 7, 9))).toBe('2026-01-05T07:09');
});
