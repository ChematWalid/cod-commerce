import type { ImportFormat } from '@cod/shared';

/** Bounded words and numbers a span carries. */
export type SpanAttributes = Readonly<Record<string, string | number>>;
/** Adds one attribute to the running span. */
export type Annotate = (key: string, value: string | number) => void;

/** What the list read: a page or the tab counts. */
export type ListKind = 'list' | 'counts';
/** The search the merchant typed: none, an order number or phone matched exactly, or words matched by trigram. */
export type ListSearch = 'none' | 'exact' | 'fuzzy';
/** Whose rows the caller reads: every order of a store, or only the ones assigned to them. */
export type ListReach = 'all' | 'assigned';
/** Labels of the list duration histogram and the list span. */
export interface ListLabels {
  readonly kind: ListKind;
  readonly search: ListSearch;
  readonly reach: ListReach;
}

/** An export written during the request, or by the worker. */
export type ExportMode = 'sync' | 'job';
/** How an export ended; `too_many_rows` is the merchant's filter, not a fault. */
export type ExportOutcome = 'done' | 'failed' | 'too_many_rows';
/** A bulk action's status as a bounded word: the three API statuses, any other is a custom status. */
export type BulkActionLabel = 'confirmed' | 'canceled' | 'pending' | 'custom';

/** One export that ended, as the signals say it. */
export interface ExportEnd {
  readonly exportId: string;
  readonly format: ImportFormat;
  readonly mode: ExportMode;
  readonly seconds: number;
}

/** Where the buyers' standings were read for: an orders list page or one order's page. */
export type StandingsSurface = 'list' | 'detail';

/** The signals order-ops emits (P4.S2): counters, histograms, spans and JSON logs, none of them with personal data. */
export interface OrderOpsMeter {
  /** One list or counts read took `seconds`. */
  listQuery(labels: ListLabels, seconds: number): void;
  /** An export file was written: the duration, a `done` job and its log. */
  exportDone(end: ExportEnd, rowCount: number): void;
  /** An export ended without a file: the duration, its outcome and, for a fault, its log with the error class. */
  exportEnded(
    end: ExportEnd,
    outcome: Exclude<ExportOutcome, 'done'>,
    error: { code: string; errorClass: string },
  ): void;
  /** The worker was lost with an export and its row was ended: a `failed` job and its log, without a duration. */
  exportGivenUp(lost: Pick<ExportEnd, 'exportId' | 'format'>, errorCode: string): void;
  /** An export row was stored and handed to the worker. */
  exportQueued(exportId: string, format: ImportFormat): void;
  /** One order of a bulk status change was run. */
  bulkAction(action: BulkActionLabel, outcome: 'ok' | 'refused'): void;
  /** A standings read failed and was answered as none: the counter and a log with the error class, no phones. */
  standingsFailed(surface: StandingsSurface, errorClass: string): void;
  /** Runs `work` in a span; attributes are bounded words and numbers, never query text. `work` may add more as it learns them. */
  span<T>(name: string, attributes: SpanAttributes, work: (annotate: Annotate) => Promise<T>): Promise<T>;
}

/** Injection token of the {@link OrderOpsMeter}. */
export const ORDER_OPS_METER = Symbol('ORDER_OPS_METER');
