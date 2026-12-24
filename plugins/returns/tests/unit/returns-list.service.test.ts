import { RETURN_ERROR_CODES as C, type ReturnRow, type ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ReturnsListService } from '../../application/returns-list.service';
import type { ReturnKey, ReturnsReads, ReturnsSearch, ReturnsWindow } from '../../domain/ports/returns-reads.port';

const keyOf = (id: number): ReturnKey => ({
  id: String(id),
  codOrderId: '1',
  storeId: '2',
  kind: 'after-delivery',
  openedAt: '2026-12-01T00:00:00.000Z',
  cancellable: false,
  processedAt: null,
  carrierAccountId: null,
  trackingNumber: null,
  cursor: `c${String(id)}`,
});

/** Reads over a fixed list, ids in list order; `found` says which states have a return at all. */
function reads(ids: readonly number[], found: readonly ReturnState[] = [], inReach = false, totals = [1500, 3]) {
  const [open = 0, processed = 0] = totals;
  const asked: ReturnsSearch[] = [];
  const port: ReturnsReads<null> = {
    find: (_ctx, search, { limit, after, before }: ReturnsWindow) => {
      asked.push(search);
      if (search.code !== undefined) {
        return Promise.resolve(search.states.some((state) => found.includes(state)) ? [keyOf(9)] : []);
      }
      const at = (cursor: string) => ids.map(keyOf).findIndex((key) => key.cursor === cursor);
      const keys = ids.map(keyOf);
      if (before !== undefined) return Promise.resolve(keys.slice(0, at(before)).slice(-limit));
      return Promise.resolve(keys.slice(after === undefined ? 0 : at(after) + 1).slice(0, limit));
    },
    count: (_ctx, search, cap) => {
      asked.push(search);
      return Promise.resolve(Math.min(search.states.includes('open') ? open : processed, cap));
    },
    rows: (_ctx, keys) => Promise.resolve(keys.map(({ id }) => ({ id }) as ReturnRow)),
    hasOrder: () => Promise.resolve(inReach),
  };
  return { service: new ReturnsListService(port), asked };
}

const idsOf = ({ items }: { items: readonly ReturnRow[] }) => items.map(({ id }) => id);
const search: ReturnsSearch = { states: ['open'], sort: 'newest' };

describe('a page of returns', () => {
  it('walks forward and back by cursor, saying which side has more', async () => {
    const { service } = reads([1, 2, 3, 4, 5]);

    const first = await service.page(null, search, { limit: 2 });
    const second = await service.page(null, search, { limit: 2, after: 'c2' });
    const last = await service.page(null, search, { limit: 2, after: 'c4' });
    const back = await service.page(null, search, { limit: 2, before: 'c5' });
    const top = await service.page(null, search, { limit: 2, before: 'c3' });

    expect([first, second, last, back, top].map(idsOf)).toEqual([
      ['1', '2'],
      ['3', '4'],
      ['5'],
      ['3', '4'],
      ['1', '2'],
    ]);
    expect([first, second, last, back, top].map(({ pageInfo: p }) => [p.hasPreviousPage, p.hasNextPage])).toEqual([
      [false, true],
      [true, true],
      [true, false],
      [true, true],
      [false, true],
    ]);
    expect(second.pageInfo).toMatchObject({ startCursor: 'c3', endCursor: 'c4' });
  });

  it('answers an empty page with no cursor', async () => {
    const { service } = reads([]);

    const page = await service.page(null, search, { limit: 2 });

    expect(page).toEqual({
      items: [],
      pageInfo: { startCursor: null, endCursor: null, hasNextPage: false, hasPreviousPage: false },
    });
  });

  it('counts every tab, no further than the cap', async () => {
    const { service, asked } = reads([]);

    const counts = await service.counts(null, search);

    expect(counts).toEqual([
      { view: 'to-process', count: 1000, capped: true },
      { view: 'processed', count: 3, capped: false },
      { view: 'all', count: 1000, capped: true },
    ]);
    expect(asked.map(({ states }) => states)).toEqual([['open'], ['processed']]);
  });

  it.each([
    ['at the cap', [600, 400], 1000, false],
    ['past it, neither tab alone', [600, 401], 1000, true],
  ])('adds the two tabs for "all", %s', async (_case, totals, count, capped) => {
    const { service } = reads([], [], false, totals);

    const counts = await service.counts(null, search);

    expect(counts.at(-1)).toEqual({ view: 'all', count, capped });
  });
});

describe('a scanned code', () => {
  it('answers the open returns it names, at most five', async () => {
    const { service, asked } = reads([], ['open']);

    const answer = await service.scan(null, 'AB1');

    expect(idsOf(answer)).toEqual(['9']);
    expect(asked).toEqual([{ states: ['open'], code: 'AB1', sort: 'oldest' }]);
  });

  it.each([
    ['already processed', ['processed'], true, C.ALREADY_PROCESSED],
    ['nothing is waiting', [], true, C.NOTHING_WAITING],
    ['unknown', [], false, C.NOT_FOUND],
  ] as const)('says %s when nothing is open', async (_name, states, inReach, code) => {
    const { service } = reads([], states, inReach);

    await expect(service.scan(null, 'AB1')).rejects.toMatchObject({ code });
  });
});

describe('one return', () => {
  it('is not found when the reach has no such open or processed return', async () => {
    const { service, asked } = reads([]);

    await expect(service.one(null, '7')).rejects.toMatchObject({ code: C.NOT_FOUND });
    expect(asked).toEqual([{ states: ['open', 'processed'], id: '7', sort: 'newest' }]);
  });
});
