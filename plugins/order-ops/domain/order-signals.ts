import { normalizeBuyerPhone, type OrderListQuery } from '@cod/shared';
import { ORDER_EXPORT_ROW_BUCKETS } from './constants';
import type { BulkActionLabel, ListSearch } from './ports/order-ops-meter.port';

/** `#12`: an order number typed with its hash. */
const ORDER_NUMBER_TYPED = /^#\s*\d+$/u;

/**
 * The kind of search `q` is, for a label. Mirrors the list's own rule (intake `orderSearchOf`: a `#number` or a phone is
 * matched exactly, any other text by trigram) without importing it.
 * shortcut: the rule is copied in two lines; export intake's classifier from its entry when it gains a third kind.
 */
export function searchKindOf(q: OrderListQuery['q']): ListSearch {
  if (q === undefined) return 'none';
  return ORDER_NUMBER_TYPED.test(q.trim()) || normalizeBuyerPhone(q).ok ? 'exact' : 'fuzzy';
}

const API_STATUS_LABELS: readonly string[] = ['confirmed', 'canceled', 'pending'];

/** A bulk status as the counter's bounded `action` label: any status that is not one of the three is a custom one. */
export function bulkActionLabelOf(status: string): BulkActionLabel {
  return API_STATUS_LABELS.includes(status) ? (status as BulkActionLabel) : 'custom';
}

/** A row count as its bucket's upper edge (`<=100`), the biggest as `>20000`: a span attribute that groups traces. */
export function rowBucketOf(rowCount: number): string {
  const edge = ORDER_EXPORT_ROW_BUCKETS.find((limit) => rowCount <= limit);
  return edge === undefined ? `>${String(ORDER_EXPORT_ROW_BUCKETS.at(-1))}` : `<=${String(edge)}`;
}
