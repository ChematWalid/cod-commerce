import { expect, it } from 'vitest';
import { scrollToShow } from '../../dashboard/model/scroll-into-row';

const ROW = { left: 0, right: 343 };

it.each([
  ['cut off at the right, as the last tab of an English row', { left: 300, right: 400 }, 57],
  ['cut off at the left, as the last tab of an Arabic row', { left: -60, right: 40 }, -60],
  ['in view', { left: 100, right: 200 }, 0],
  ['wider than the row: its start', { left: -10, right: 400 }, -10],
])('scrolls a row by what its part lacks when it is %s', (_case, part, by) => {
  expect(scrollToShow(part, ROW)).toBe(by);
});
