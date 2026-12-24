import type { PARCEL_ACTION_ERROR_CODES, ParcelRef, TenantScope, TRACKING_ERROR_CODES } from '@cod/shared';
import type { ParcelLabel } from '../labels/label-model';

/** A parcel whose label its carrier makes, which must be used instead of ours (D5207). */
export interface CarrierLabelRef {
  readonly accountId: string;
  readonly parcel: ParcelRef;
}

/** An order's current parcel as printing reads it. */
export interface LabelledParcel {
  readonly dispatching: boolean;
  /** Null when we draw the label. */
  readonly carrierLabel: CarrierLabelRef | null;
  readonly label: ParcelLabel;
}

export interface LabelReads {
  /** By the order's public id; an order with no parcel at a carrier is left out. */
  of(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, LabelledParcel>>;
}

/** What was fetched of the carriers' own labels. */
export interface FetchedLabels {
  /** The PDF of each parcel, by its reference; null for one that cannot be had or is larger than we print. */
  readonly files: ReadonlyMap<string, Uint8Array | null>;
  /** Why some are missing, when the merchant can do something about it: a refused login first, then an outage or no time left. */
  readonly missing: typeof PARCEL_ACTION_ERROR_CODES.AUTH_FAILED | typeof TRACKING_ERROR_CODES.LABELS_FAILED | null;
}

/** The carriers' own labels. Worker only: each one is a request to a carrier. */
export interface CarrierLabels {
  /**
   * A label that cannot be had, or not in the job's time, costs only itself. An outage is thrown for the queue to run the job again, except on its
   * last run.
   *
   * @throws {TrackingRefusalError} `carrier-label-unavailable` when the business is suspended.
   */
  fetch(scope: TenantScope, refs: readonly CarrierLabelRef[], isLast: boolean): Promise<FetchedLabels>;
}

/** One place in the PDF. */
export interface LabelSheet {
  readonly label: ParcelLabel;
  /** The carrier's PDF to print instead of our label; null when it was refused; absent when the label is ours. */
  readonly carrierPdf?: Uint8Array | null;
}

export interface LabelRenderer {
  /**
   * One PDF in order: a page per label of ours, the pages of a carrier's PDF, and a page that says so for each carrier's
   * PDF that cannot be printed; `refused` is how many those are.
   */
  render(sheets: readonly LabelSheet[]): Promise<{ readonly pdf: Uint8Array; readonly refused: number }>;
}

/** The private bucket's label files, one per job. */
export interface LabelFiles {
  /** Keeps the job's PDF, in place of an earlier one. */
  store(scope: TenantScope, jobId: string, pdf: Uint8Array): Promise<void>;
  /** A link to it that expires. */
  link(scope: TenantScope, jobId: string): Promise<{ readonly url: string; readonly expiresAt: Date }>;
}
