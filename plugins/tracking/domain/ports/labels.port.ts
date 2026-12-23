import type { TenantScope } from '@cod/shared';
import type { ParcelLabel } from '../labels/label-model';

/** An order's current parcel as printing reads it. */
export interface LabelledParcel {
  readonly dispatching: boolean;
  /** The carrier prints its own label, which must be used instead of ours (D5207). */
  readonly carrierPrints: boolean;
  readonly label: ParcelLabel;
}

export interface LabelReads {
  /** By the order's public id; an order with no parcel at a carrier is left out. */
  of(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, LabelledParcel>>;
}

export interface LabelRenderer {
  /** One PDF, a page per label, in order. */
  render(labels: readonly ParcelLabel[]): Promise<Uint8Array>;
}

/** The private bucket's label files, one per job. */
export interface LabelFiles {
  /** Keeps the job's PDF, in place of an earlier one. */
  store(scope: TenantScope, jobId: string, pdf: Uint8Array): Promise<void>;
  /** A link to it that expires. */
  link(scope: TenantScope, jobId: string): Promise<{ readonly url: string; readonly expiresAt: Date }>;
}
