import type { SpamSummaryView } from '@cod/shared';
import { ALL_STORES, type HeldListState } from './held-list-state';

/** A catalogue id and the numbers its text takes. */
export interface CountMessage {
  readonly id: string;
  readonly values: Readonly<Record<string, number>>;
}

/**
 * What the count line over the list says. Held per store is known from the summary, so without a search or device the
 * count is exact; with one, only the pages read so far are known, and the line says whether more wait.
 */
export function heldCountMessageOf(
  state: HeldListState,
  summary: SpamSummaryView | undefined,
  shown: number,
  hasMore: boolean,
): CountMessage {
  const narrowed = state.search.trim() !== '' || state.deviceKey !== undefined;
  if (narrowed || summary === undefined) {
    return { id: hasMore ? 'spam.count-shown-more' : 'spam.count-shown', values: { count: shown } };
  }
  const stores = summary.stores.filter(({ storeId }) => state.storeId === ALL_STORES || storeId === state.storeId);
  return { id: 'spam.count-held', values: { count: stores.reduce((sum, { heldCount }) => sum + heldCount, 0) } };
}
