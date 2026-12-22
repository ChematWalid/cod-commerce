import type { TenantScope, TrackingStatus } from '@cod/shared';

/** Orders whose parcel has been at `status` since before `before`. */
export interface LateBatch {
  readonly status: TrackingStatus;
  readonly before: Date;
  readonly at: Date;
  readonly limit: number;
}

export interface LateParcels {
  /** Marks up to `limit` of them late since `at`, in one transaction, and returns how many. */
  flag(scope: TenantScope, batch: LateBatch): Promise<number>;
}

export interface LateBusinesses {
  after(id: string | undefined): Promise<{ readonly scopes: readonly TenantScope[]; readonly nextAfter?: string }>;
}

export interface LateScanSignals {
  failed(businessId: string, error: unknown): void;
  flagged(stage: TrackingStatus, count: number): void;
}
