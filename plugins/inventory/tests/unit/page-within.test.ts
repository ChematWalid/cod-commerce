import { describe, expect, it } from 'vitest';
import { pageWithin } from '../../application/page-within';
import type { PageWindow } from '../../domain/ports/stock-reads.port';

const NEWEST_FIRST = [5, 4, 3, 2, 1];

const read = ({ after, before, limit }: PageWindow<number>): Promise<number[]> => {
  if (before !== undefined) return Promise.resolve(NEWEST_FIRST.filter((row) => row > before).slice(-limit));
  return Promise.resolve(NEWEST_FIRST.filter((row) => after === undefined || row < after).slice(0, limit));
};
const pageOf = (window: Omit<PageWindow<number>, 'limit'>) =>
  pageWithin({ ...window, limit: 2 }, { read, positionOf: (row: number) => row, cursorOf: String });

describe('a page of rows that go forward and back', () => {
  it.each([
    ['the first', {}, [5, 4], { hasPreviousPage: false, hasNextPage: true }],
    ['the middle', { after: 4 }, [3, 2], { hasPreviousPage: true, hasNextPage: true }],
    ['the last', { after: 2 }, [1], { hasPreviousPage: true, hasNextPage: false }],
    ['the middle, coming back', { before: 1 }, [3, 2], { hasPreviousPage: true, hasNextPage: true }],
    ['the first, coming back', { before: 3 }, [5, 4], { hasPreviousPage: false, hasNextPage: true }],
    ['nothing past the end', { after: 1 }, [], { hasPreviousPage: true, hasNextPage: false }],
    ['nothing before the start', { before: 5 }, [], { hasPreviousPage: false, hasNextPage: true }],
  ])('is %s', async (_case, window, rows, sides) => {
    const page = await pageOf(window);

    expect(page.rows).toEqual(rows);
    expect(page.pageInfo).toEqual({
      startCursor: rows[0] === undefined ? null : String(rows[0]),
      endCursor: rows.length === 0 ? null : String(rows.at(-1)),
      ...sides,
    });
  });
});
