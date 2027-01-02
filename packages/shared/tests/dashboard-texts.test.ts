import { expect, it } from 'vitest';
import { listOfNames, localMinuteOf, separatorOf } from '../src';

it('lists names with the comma of the language', () => {
  expect(['ar', 'ar-DZ', 'en'].map(separatorOf)).toEqual(['، ', '، ', ', ']);
});

it('writes a moment as a date and time field takes it', () => {
  expect(localMinuteOf(new Date(2026, 0, 5, 7, 9))).toBe('2026-01-05T07:09');
});

it('keeps a name and a date of a list in their own direction', () => {
  expect(listOfNames(['Shop rent', '2027/01/01'], 'ar')).toBe('\u2068Shop rent\u2069، \u20682027/01/01\u2069');
});
