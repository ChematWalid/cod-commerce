import type { ProfitSort } from '@cod/shared';
import type { ViewFigures } from './view-figures';

/** Where a row stands: a lower rank first, a missing rank last, and equal ranks by key. */
export interface RankPosition {
  readonly rank: number | null;
  readonly key: string | null;
}

export type Ranked = ViewFigures & RankPosition;

type RankOf = (row: ViewFigures) => number | null;

const RANKS: Readonly<Record<ProfitSort, RankOf>> = {
  collected: ({ collected }) => 0 - collected,
  profit: ({ profit }) => 0 - profit,
  'lowest-rate': ({ delivered, cameBack }) => (delivered + cameBack === 0 ? null : delivered / (delivered + cameBack)),
};

function byValue<T extends number | string>(one: T | null, other: T | null): number {
  if (one === other) return 0;
  if (one === null) return 1;
  return other === null || one < other ? -1 : 1;
}

const byRank = (one: RankPosition, other: RankPosition): number =>
  byValue(one.rank, other.rank) || byValue(one.key, other.key);

const ranked = (rankOf: RankOf, rows: readonly ViewFigures[]): readonly Ranked[] =>
  rows.map((row) => ({ ...row, rank: rankOf(row) })).sort(byRank);

export const rankedBy = (sort: ProfitSort, rows: readonly ViewFigures[]): readonly Ranked[] =>
  ranked(RANKS[sort], rows);

export const rankedByOrders = (rows: readonly ViewFigures[]): readonly Ranked[] =>
  ranked(({ placed }) => 0 - placed, rows);

export interface RankWindow {
  readonly after?: RankPosition;
  readonly limit: number;
}

export function pageOfRanked(all: readonly Ranked[], { after, limit }: RankWindow) {
  const left = after === undefined ? all : all.filter((row) => byRank(row, after) > 0);
  const rows = left.slice(0, limit);
  const last = rows.at(-1);
  const next: RankPosition | null =
    left.length > limit && last !== undefined ? { rank: last.rank, key: last.key } : null;
  return { rows, next };
}
