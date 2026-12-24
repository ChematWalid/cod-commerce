import type { ParcelRef, TenantScope } from '@cod/shared';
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

/** The carriers' own labels. Worker only: each one is a request to a carrier. */
export interface CarrierLabels {
  /**
   * The PDF of each parcel, by its reference.
   *
   * @throws {TrackingRefusalError} `carrier-label-unavailable` when a carrier will not give one; any other error may pass.
   */
  fetch(scope: TenantScope, refs: readonly CarrierLabelRef[]): Promise<ReadonlyMap<string, Uint8Array>>;
}

export interface LabelRenderer {
  /** One PDF in order: a page per label of ours, and the pages of a carrier's PDF. */
  render(labels: readonly (ParcelLabel | Uint8Array)[]): Promise<Uint8Array>;
}

/** The private bucket's label files, one per job. */
export interface LabelFiles {
  /** Keeps the job's PDF, in place of an earlier one. */
  store(scope: TenantScope, jobId: string, pdf: Uint8Array): Promise<void>;
  /** A link to it that expires. */
  link(scope: TenantScope, jobId: string): Promise<{ readonly url: string; readonly expiresAt: Date }>;
}
