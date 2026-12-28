import { type BulkStatusResult, ORDER_BULK_MAX, STOCK_WARNINGS } from '@cod/shared';

export const BULK_CONFIRM_STATUS = 'confirmed';
/** The target that takes a reason and a note. */
export const BULK_CANCEL_STATUS = 'canceled';

/** The statuses a bulk change always offers, as the API names them; the business's custom ones follow. */
export const BULK_BUILT_IN_TARGETS = [
  { status: BULK_CONFIRM_STATUS, labelId: 'order-ops.status-confirmed' },
  { status: BULK_CANCEL_STATUS, labelId: 'order-ops.status-canceled' },
] as const;

/** What the dialog sends: the target and, for a cancel, its reason and note. */
export interface BulkStatusRequest {
  readonly ids: readonly string[];
  readonly status: string;
  readonly cancelReasonId?: string;
  readonly note?: string;
}

/** The `POST /orders/bulk` body; a reason or note goes with the cancel only (the schema refuses them otherwise). */
export function bulkBodyOf(request: BulkStatusRequest): object {
  const { ids, status, cancelReasonId, note } = request;
  return status === BULK_CANCEL_STATUS ? { ids, status, cancelReasonId, note } : { ids, status };
}

/** Whether `count` orders fit in one bulk change. */
export const fitsBulk = (count: number): boolean => count > 0 && count <= ORDER_BULK_MAX;

export interface BulkWarned {
  readonly titleId: string;
  readonly ids: readonly string[];
}

/** What a bulk change did: how many orders changed, and which were refused with their code. */
export interface BulkSummary {
  readonly changed: number;
  readonly refused: readonly { readonly id: string; readonly code: string | undefined }[];
  readonly warned: readonly BulkWarned[];
}

const WARNED_TITLES = [
  { titleId: 'order-ops.bulk-confirmed-short', messages: [STOCK_WARNINGS.SHORT, STOCK_WARNINGS.SHORT_BUT_SELLS_ON] },
  { titleId: 'order-ops.bulk-confirmed-unchecked', messages: [STOCK_WARNINGS.NOT_CHECKED] },
] as const;

function warnedOf(results: readonly BulkStatusResult[]): readonly BulkWarned[] {
  return WARNED_TITLES.map(({ titleId, messages }) => {
    const known: readonly string[] = messages;
    const warned = results.filter(({ warnings }) => warnings?.some(({ message }) => known.includes(message)));
    return { titleId, ids: warned.map(({ id }) => id) };
  }).filter(({ ids }) => ids.length > 0);
}

/** The tally of a bulk answer. */
export function bulkSummaryOf(results: readonly BulkStatusResult[]): BulkSummary {
  return {
    changed: results.filter((result) => result.ok).length,
    refused: results.filter((result) => !result.ok).map(({ id, code }) => ({ id, code })),
    warned: warnedOf(results),
  };
}
