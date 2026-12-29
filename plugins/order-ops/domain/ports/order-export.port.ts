import type { ExportJobStatus, ImportFormat, OrderListQuery, TrackingListQuery } from '@cod/shared';
import type {
  ExportTemplateId,
  OrderExportCell,
  OrderExportJobRequest,
  OrderExportSource,
  PlaceNameScript,
} from '../order-export';

/** One keyset page of the orders an export writes, and where the next one starts. */
export interface OrderExportPage {
  readonly rows: readonly OrderExportSource[];
  readonly endCursor: string | null;
  readonly hasNextPage: boolean;
}

/**
 * The orders an export reads, through intake's list (D4200, never Vendure's orders) within the reach of `ctx`'s
 * caller (D3446).
 */
export interface OrderExportReadsPort<C> {
  /**
   * How many orders the query finds, counted no further than `cap`.
   * @throws {@link OrderListRefusedError} for a store the caller may not list, or a filter it cannot apply
   */
  countUpTo(ctx: C, query: OrderListQuery, cap: number, tracking?: TrackingListQuery): Promise<number>;
  /**
   * One page of the query, its place names in `script`.
   * @throws {@link OrderListRefusedError} for a store the caller may not list, a cursor the list never issued, or a
   * filter it cannot apply
   */
  page(ctx: C, query: OrderListQuery, script: PlaceNameScript, tracking?: TrackingListQuery): Promise<OrderExportPage>;
  /** The name of each carrier account; a deliveries export only. */
  carrierNames(ctx: C, accountIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  /**
   * Whether the worker's actor still holds what `request` needs on the job's store (D4203), and on every store when it
   * tells the payout (D6342): the request checked it at enqueue time, and a role can change before the job runs.
   */
  mayStillExport(ctx: C, request: OrderExportJobRequest): Promise<boolean>;
}

/** A written export file and how it downloads. */
export interface OrderExportFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  /** Without the dot. */
  readonly extension: string;
}

/** Where an export's file lives: its business is `ctx`'s, its store and export id these. */
export interface OrderExportFileRef {
  readonly storeId: string;
  readonly exportId: string;
}

/** Writes export files and keeps them in the private bucket (D4207, D4208). */
export interface OrderExportFilesPort<C> {
  /** The file of `format`: the header row, then the rows. */
  write(
    format: ImportFormat,
    header: readonly string[],
    rows: readonly (readonly OrderExportCell[])[],
  ): Promise<OrderExportFile>;
  /** Stores (or overwrites) the file under the export's key. */
  store(ctx: C, ref: OrderExportFileRef, file: OrderExportFile): Promise<void>;
  /** A presigned link, valid `ORDER_EXPORT_DOWNLOAD_TTL_SECONDS`, that downloads the file as `name.<extension>`. */
  downloadUrl(
    ctx: C,
    ref: OrderExportFileRef,
    download: { readonly name: string; readonly format: ImportFormat },
  ): Promise<string>;
}

/** What an order export records in the activity log: words and a count, never a buyer value. */
export interface OrderExportActivity {
  readonly exportId: string;
  readonly storeId: string;
  readonly template: ExportTemplateId;
  readonly format: ImportFormat;
  readonly rowCount: number;
}

/** Records an order export in rbac's activity log (`ORDER_EXPORTED`). */
export interface OrderExportActivityPort<C> {
  recordExport(ctx: C, activity: OrderExportActivity): Promise<void>;
}

/** A new export row: `done` for an export written during the request, `queued` for one the worker writes. */
export interface NewOrderExportJob {
  readonly id: string;
  readonly storeId: string;
  readonly status: Extract<ExportJobStatus, 'queued' | 'done'>;
  readonly format: ImportFormat;
  readonly request: OrderExportJobRequest;
  readonly rowCount: number;
  readonly at: Date;
}

/** An export row as the use cases read it; `request` is null for a row whose stored request no longer reads. */
export interface OrderExportJob {
  readonly id: string;
  readonly storeId: string;
  readonly status: ExportJobStatus;
  readonly format: ImportFormat;
  readonly request: OrderExportJobRequest | null;
  readonly rowCount: number;
  readonly errorCode: string | null;
  /** A deliveries export, read from the stored request even when the rest no longer reads. */
  readonly deliveries?: boolean;
  /** Whether the caller of this read asked for the export; never for a worker, which has no session. */
  readonly isCallers: boolean;
}

/**
 * The `order_export_job` rows of `ctx`'s business (D4207), each joining the transaction `ctx` carries; a `done` or
 * `failed` row never changes again.
 */
export interface OrderExportJobsPort<C> {
  /** Stores the row with `ctx`'s actor (the session's administrator, or the worker's job actor). */
  create(ctx: C, job: NewOrderExportJob): Promise<void>;
  /** The business's row `id`, or undefined. */
  byId(ctx: C, id: string): Promise<OrderExportJob | undefined>;
  markRunning(ctx: C, id: string, at: Date): Promise<void>;
  finish(ctx: C, id: string, done: { readonly rowCount: number; readonly at: Date }): Promise<void>;
  fail(ctx: C, id: string, failure: { readonly errorCode: string; readonly at: Date }): Promise<void>;
}

/** Hands a stored `queued` row to the `imports-exports` worker, after its row committed. */
export interface OrderExportQueuePort<C> {
  enqueue(ctx: C, ref: OrderExportFileRef): Promise<void>;
}

/** Runs `work` in one tenant transaction of `ctx`'s business. */
export interface OrderExportUnitOfWork<C> {
  run<T>(ctx: C, work: (tx: C) => Promise<T>): Promise<T>;
}
