import {
  ORDER_COUNT_CAP,
  RETURN_ERROR_CODES as C,
  RETURN_SCAN_MAX,
  RETURN_VIEWS,
  type ReturnRow,
  type ReturnsPage,
  type ReturnView,
  type ReturnViewCount,
} from '@cod/shared';
import { RETURN_VIEW_STATES } from '../domain/constants';
import { ReturnRefusalError } from '../domain/errors';
import type { ReturnKey, ReturnsReads, ReturnsSearch, ReturnsWindow } from '../domain/ports/returns-reads.port';

/** The returns page: its list, its tabs' counts, one return and the scanner's look-up. */
export class ReturnsListService<C> {
  constructor(private readonly reads: ReturnsReads<C>) {}

  /** A keyset page: `after` walks further down the list, `before` back up. */
  async page(ctx: C, search: ReturnsSearch, window: ReturnsWindow): Promise<ReturnsPage> {
    const { limit, before } = window;
    const found = await this.reads.find(ctx, search, { ...window, limit: limit + 1 });
    // A `before` page comes nearest-to-the-cursor last, so its extra key is the first one.
    const keys = before === undefined ? found.slice(0, limit) : found.slice(-limit);
    return {
      items: await this.reads.rows(ctx, keys),
      pageInfo: await this.pageInfoOf(ctx, search, window, { keys, more: found.length > limit }),
    };
  }

  /** `more`: rows lie further the way the page was read; the other side is asked for. */
  private async pageInfoOf(
    ctx: C,
    search: ReturnsSearch,
    { after, before }: ReturnsWindow,
    { keys, more }: { readonly keys: readonly ReturnKey[]; readonly more: boolean },
  ): Promise<ReturnsPage['pageInfo']> {
    const beyond = async (side: 'after' | 'before', from: string): Promise<boolean> =>
      (await this.reads.find(ctx, search, { limit: 1, [side]: from })).length > 0;
    const startCursor = keys.at(0)?.cursor ?? null;
    const endCursor = keys.at(-1)?.cursor ?? null;
    const ends = { startCursor, endCursor };
    if (before !== undefined) {
      return { ...ends, hasNextPage: await beyond('after', endCursor ?? before), hasPreviousPage: more };
    }
    const hasPreviousPage = after !== undefined && (await beyond('before', startCursor ?? after));
    return { ...ends, hasNextPage: more, hasPreviousPage };
  }

  /** Every tab's count within the other filters. "All" holds what the other two tabs hold, so it is their sum. */
  async counts(ctx: C, search: ReturnsSearch): Promise<ReturnViewCount[]> {
    const countOf = (view: 'to-process' | 'processed'): Promise<number> =>
      this.reads.count(ctx, { ...search, states: RETURN_VIEW_STATES[view] }, ORDER_COUNT_CAP + 1);
    const [toProcess, processed] = await Promise.all([countOf('to-process'), countOf('processed')]);
    const found: Readonly<Record<ReturnView, number>> = {
      'to-process': toProcess,
      processed,
      all: toProcess + processed,
    };
    return RETURN_VIEWS.map((view) => ({
      view,
      count: Math.min(found[view], ORDER_COUNT_CAP),
      capped: found[view] > ORDER_COUNT_CAP,
    }));
  }

  /** @throws {ReturnRefusalError} `NOT_FOUND` for a planned or void return, or one out of reach. */
  async one(ctx: C, id: string): Promise<ReturnRow> {
    const keys = await this.reads.find(ctx, { states: RETURN_VIEW_STATES.all, id, sort: 'newest' }, { limit: 1 });
    const [row] = await this.reads.rows(ctx, keys);
    if (row === undefined) throw new ReturnRefusalError(C.NOT_FOUND);
    return row;
  }

  /**
   * The open returns a scanned code names, the longest waiting first.
   *
   * @throws {ReturnRefusalError} with none open: `ALREADY_PROCESSED` when one was processed, `NOTHING_WAITING` when the
   * code is an order in reach, else `NOT_FOUND`.
   */
  async scan(ctx: C, code: string): Promise<{ items: ReturnRow[] }> {
    const open = await this.scanned(ctx, 'to-process', code, RETURN_SCAN_MAX);
    if (open.length > 0) return { items: await this.reads.rows(ctx, open) };
    if ((await this.scanned(ctx, 'processed', code, 1)).length > 0) {
      throw new ReturnRefusalError(C.ALREADY_PROCESSED);
    }
    throw new ReturnRefusalError((await this.reads.hasOrder(ctx, code)) ? C.NOTHING_WAITING : C.NOT_FOUND);
  }

  private scanned(
    ctx: C,
    view: 'to-process' | 'processed',
    code: string,
    limit: number,
  ): Promise<readonly ReturnKey[]> {
    return this.reads.find(ctx, { states: RETURN_VIEW_STATES[view], code, sort: 'oldest' }, { limit });
  }
}
