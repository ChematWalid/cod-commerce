import { describe, expect, it } from 'vitest';
import { stockHistoryCursorOf, stockHistoryQuerySchema, stockListQuerySchema } from '../../src/index';

const takes = (schema: { safeParse: (query: unknown) => { success: boolean } }, query: unknown): boolean =>
  schema.safeParse(query).success;

describe('the query of the stock list', () => {
  it('reads stores from one text and pages of 50 when nothing is asked', () => {
    expect(stockListQuerySchema.parse({ storeIds: '11,12', q: ' shirt ' })).toEqual({
      storeIds: ['11', '12'],
      q: 'shirt',
      limit: 50,
    });
    expect(stockListQuerySchema.parse({})).toEqual({ limit: 50 });
  });

  it.each([
    ['no store at all', { storeIds: '' }],
    ['a status it does not know', { status: 'plenty' }],
    ['an empty search', { q: ' ' }],
    ['a search the database cannot read', { q: 'a\u0000b' }],
    ['a search that turns its own text around', { q: 'a\u202Eb' }],
    ['a search with half a letter', { q: 'a\uD83D' }],
    ['a page above the most', { limit: '101' }],
    ['a cursor that is no product', { after: '1.5' }],
    ['both ways at once', { after: '9', before: '3' }],
    ['a sort nobody offers', { sort: 'price' }],
  ])('refuses %s', (_case, query) => {
    expect(takes(stockListQuerySchema, query)).toBe(false);
  });
});

describe('the query of the stock history', () => {
  it('reads back the cursor it wrote', () => {
    const position = { recordedAt: new Date('2026-12-28T10:00:00.123Z'), id: '901' };

    expect(stockHistoryQuerySchema.parse({ after: stockHistoryCursorOf(position) }).after).toEqual(position);
    expect(stockHistoryQuerySchema.parse({ before: stockHistoryCursorOf(position) }).before).toEqual(position);
  });

  it.each([
    ['days the wrong way round', { from: '2026-12-02', to: '2026-12-01' }],
    ['a reason it does not know', { reasons: 'stolen' }],
    ['a direction of nothing', { direction: 'none' }],
    ['half a cursor', { before: '2026-12-28T10:00:00.123Z' }],
    ['both ways at once', { after: '2026-12-28T10:00:00.123Z_1', before: '2026-12-28T10:00:00.123Z_2' }],
    ['a cursor of another list', { after: 'W10_1' }],
    ['a cursor with more', { after: '2026-12-28T10:00:00.123Z_1_2' }],
  ])('refuses %s', (_case, query) => {
    expect(takes(stockHistoryQuerySchema, query)).toBe(false);
  });
});
