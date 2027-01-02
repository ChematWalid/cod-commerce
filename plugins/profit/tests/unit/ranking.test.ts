import { describe, expect, it } from 'vitest';
import { pageOfRanked, rankedBy, rankedByOrders, type RankPosition } from '../../domain/ranking';
import type { ViewFigures } from '../../domain/view-figures';

const NONE: ViewFigures = {
  ...{ key: '1', isOutside: false, profit: 0, collected: 0, adCost: null, isIncomplete: false },
  ...{ delivered: 0, cameBack: 0, placed: 0 },
};
const keysOf = (rows: readonly RankPosition[]) => rows.map(({ key }) => key);

describe('the order of a view', () => {
  const rows = [
    { ...NONE, key: '1', profit: -5, collected: 10, delivered: 1, cameBack: 1, placed: 1 },
    { ...NONE, key: '2', profit: 9, collected: 10 },
    { ...NONE, key: null, profit: 3, collected: 40, delivered: 1, cameBack: 2, placed: 7 },
  ];

  it('is the most collected, the most earned or the lowest rate first, without a finished parcel last', () => {
    expect(keysOf(rankedBy('collected', rows))).toEqual([null, '1', '2']);
    expect(keysOf(rankedBy('profit', rows))).toEqual(['2', null, '1']);
    expect(keysOf(rankedBy('lowest-rate', rows))).toEqual([null, '1', '2']);
    expect(keysOf(rankedByOrders(rows))).toEqual([null, '1', '2']);
  });

  it.each(['collected', 'profit', 'lowest-rate'] as const)('by %s holds every row once over its pages', (sort) => {
    const many = Array.from({ length: 23 }, (_, index) => ({
      ...{ ...NONE, key: index === 0 ? null : String(index), profit: index % 3, collected: index % 2 },
      ...{ delivered: index % 4, cameBack: index % 2 },
    }));
    const ranked = rankedBy(sort, many);
    const seen: (string | null)[] = [];
    let after: RankPosition | undefined;
    do {
      const { rows: page, next } = pageOfRanked(ranked, { after, limit: 4 });
      seen.push(...keysOf(page));
      after = next ?? undefined;
    } while (after !== undefined);

    expect(seen).toEqual(keysOf(ranked));
    expect(new Set(seen).size).toBe(many.length);
  });
});
