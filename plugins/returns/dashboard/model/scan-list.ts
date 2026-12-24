import {
  type BulkProcessResult,
  isolateLtr,
  MOVE_CONFLICT_CODE,
  ORDER_BULK_MAX,
  RETURN_ERROR_CODES as C,
  type ReturnRow,
} from '@cod/shared';
import { errorMessageIdOf, ReturnsApiError } from './errors';
import { numberOf } from './split';

/** A scanned return and what became of it since; `code` says why it failed. */
export interface ScanEntry {
  readonly row: ReturnRow;
  readonly status: 'waiting' | 'done' | 'failed';
  readonly code?: string | undefined;
}

/** The scanned returns, the latest first, one per return id however its code was typed. */
export type ScanList = readonly ScanEntry[];

export interface Scanned {
  readonly list: ScanList;
  readonly added: readonly ReturnRow[];
  /** Some of the rows found no room. */
  readonly isFull: boolean;
}

/** The lookup searches every store the member reaches; this page lists and processes its own store's returns only. */
export function ofStore(rows: readonly ReturnRow[], storeId: string): { own: ReturnRow[]; isElsewhere: boolean } {
  const own = rows.filter((row) => row.storeId === storeId);
  return { own, isElsewhere: own.length === 0 && rows.length > 0 };
}

export const OTHER_STORE: ScanReport = { tone: 'miss', id: 'returns.scan-other-store' };

/** Adds what a lookup found, up to as many rows as one bulk takes. */
export function scannedInto(list: ScanList, rows: readonly ReturnRow[]): Scanned {
  const fresh = rows.filter((row) => !list.some((entry) => entry.row.id === row.id));
  const added = fresh.slice(0, Math.max(0, ORDER_BULK_MAX - list.length));
  const entries: ScanList = added.map((row) => ({ row, status: 'waiting' }));
  return { list: [...entries, ...list], added, isFull: added.length < fresh.length };
}

/** How processing a return ended, from a bulk answer or from its dialog. */
export interface Outcome extends Pick<BulkProcessResult, 'id' | 'status'> {
  readonly code?: string | undefined;
}

/** Each outcome merged into its row by id; rows without one stay as they are. */
export function settled(list: ScanList, results: readonly Outcome[]): ScanList {
  return list.map((entry): ScanEntry => {
    const result = results.find(({ id }) => id === entry.row.id);
    if (result === undefined) return entry;
    return { row: entry.row, status: result.status, code: result.code };
  });
}

export const without = (list: ScanList, id: string): ScanList => list.filter((entry) => entry.row.id !== id);

export const withoutDone = (list: ScanList): ScanList => list.filter((entry) => entry.status !== 'done');

/** Failures that trying again can get past. */
const RETRYABLE: readonly string[] = [C.INTERNAL, MOVE_CONFLICT_CODE];

/** The returns a bulk would still process. */
export const pendingIds = (list: ScanList): string[] =>
  list
    .filter(({ status, code }) => status === 'waiting' || (status === 'failed' && RETRYABLE.includes(code ?? '')))
    .map(({ row }) => row.id);

export interface ScanReport {
  readonly tone: 'hit' | 'miss';
  readonly id: string;
  readonly values?: Readonly<Record<string, string | number>>;
}

/** What to say of a lookup that found returns. */
export function reportOf(rows: readonly ReturnRow[], { added, isFull }: Scanned): ScanReport {
  if (isFull) return { tone: 'miss', id: 'returns.scan-full', values: { max: ORDER_BULK_MAX } };
  const [row] = added.length === 0 ? rows : added;
  if (row === undefined) return { tone: 'miss', id: 'returns.scan-not-found' };
  if (added.length > 1) return { tone: 'hit', id: 'returns.scan-added-many', values: { count: added.length } };
  const values = { number: isolateLtr(numberOf(row)) };
  return added.length === 1
    ? { tone: 'hit', id: 'returns.scan-added', values }
    : { tone: 'miss', id: 'returns.scan-duplicate', values };
}

/** A lookup that found nothing: the code may be mistyped, so it does not ask for a list reload as a page would. */
export function missOf(error: unknown): ScanReport {
  const isUnknown = error instanceof ReturnsApiError && error.code === C.NOT_FOUND;
  return { tone: 'miss', id: isUnknown ? 'returns.scan-not-found' : errorMessageIdOf(error) };
}
