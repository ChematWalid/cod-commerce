import type { StockPageInfo } from '@cod/shared';
import type { PageWindow } from '../domain/ports/stock-reads.port';

interface PageReads<Row, Position> {
  readonly read: (window: PageWindow<Position>) => Promise<readonly Row[]>;
  readonly positionOf: (row: Row) => Position;
  readonly cursorOf: (row: Row) => string;
}

export interface FoundPage<Row> {
  readonly rows: readonly Row[];
  readonly pageInfo: StockPageInfo;
}

export async function pageWithin<Row, Position>(
  { after, before, limit }: PageWindow<Position>,
  { read, positionOf, cursorOf }: PageReads<Row, Position>,
): Promise<FoundPage<Row>> {
  const found = await read({ after, before, limit: limit + 1 });
  const rows = before === undefined ? found.slice(0, limit) : found.slice(-limit);
  const [first, last] = [rows.at(0), rows.at(-1)];
  const hasMore = found.length > limit;
  const isAny = async (window: Omit<PageWindow<Position>, 'limit'>): Promise<boolean> =>
    (await read({ ...window, limit: 1 })).length > 0;
  const ends = {
    startCursor: first === undefined ? null : cursorOf(first),
    endCursor: last === undefined ? null : cursorOf(last),
  };
  if (before !== undefined) {
    const hasNextPage = await isAny({ after: last === undefined ? before : positionOf(last) });
    return { rows, pageInfo: { ...ends, hasNextPage, hasPreviousPage: hasMore } };
  }
  const hasPreviousPage =
    after !== undefined && (await isAny({ before: first === undefined ? after : positionOf(first) }));
  return { rows, pageInfo: { ...ends, hasNextPage: hasMore, hasPreviousPage } };
}
