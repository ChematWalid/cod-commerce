import type { ReturnRow, ReturnSort, ReturnState } from '@cod/shared';

/** Which returns are read, within the caller's reach. */
export interface ReturnsSearch {
  readonly states: readonly ReturnState[];
  readonly sort: ReturnSort;
  readonly id?: string;
  /** The list's search text. */
  readonly q?: string;
  /** A scanned tracking or order number, matched whole. */
  readonly code?: string;
  readonly storeIds?: readonly string[];
  readonly wilayaCodes?: readonly string[];
  readonly productId?: string;
  readonly openedFrom?: Date;
  readonly openedBefore?: Date;
}

/** One return's place in the list, and the facts its row takes from the parcel. */
export interface ReturnKey extends Pick<
  ReturnRow,
  'id' | 'codOrderId' | 'storeId' | 'kind' | 'openedAt' | 'processedAt' | 'trackingNumber' | 'cancellable'
> {
  readonly carrierAccountId: string | null;
  /** Opaque: where a page starts or ends. */
  readonly cursor: string;
}

/** A page's size and the cursor it lies beyond. */
export interface ReturnsWindow {
  readonly limit: number;
  readonly after?: string;
  readonly before?: string;
}

/**
 * The returns a member may see: planned and void ones never (the states asked say so), and only the orders of their
 * reach, so keys, counts and {@link hasOrder} agree.
 *
 * @throws {ReturnRefusalError} `NOT_FOUND` for a named store out of reach, `INVALID_INPUT` for a foreign cursor.
 */
export interface ReturnsReads<C> {
  /** Up to `window.limit` keys in the search's order; with `before`, the ones nearest above it, in the same order. */
  find(ctx: C, search: ReturnsSearch, window: ReturnsWindow): Promise<readonly ReturnKey[]>;
  /** How many returns the search finds, counted no further than `cap`. */
  count(ctx: C, search: ReturnsSearch, cap: number): Promise<number>;
  /** The rows of these keys, in their order: orders, items and results each read once. */
  rows(ctx: C, keys: readonly ReturnKey[]): Promise<ReturnRow[]>;
  /** Whether an order in reach has this tracking or order number. */
  hasOrder(ctx: C, code: string): Promise<boolean>;
}
