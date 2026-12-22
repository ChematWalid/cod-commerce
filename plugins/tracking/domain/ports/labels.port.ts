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

/** The private bucket's label files. */
export interface LabelFiles {
  /** Keeps the PDF and answers a link to it that expires. */
  store(scope: TenantScope, pdf: Uint8Array): Promise<{ readonly url: string; readonly expiresAt: Date }>;
}
