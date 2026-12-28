import type { ParcelEnd, ParcelEventSource, TenantScope, TrackingStatus } from '@cod/shared';

export interface NewParcelEnd {
  readonly parcelId: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly end: ParcelEnd;
  readonly endedAt: Date;
  readonly source: ParcelEventSource;
  readonly rawStatus: string | null;
  readonly actorId: number | null;
  readonly stageBefore: TrackingStatus | null;
}

export interface ParcelEnds {
  record(scope: TenantScope, end: NewParcelEnd): Promise<string>;
  presentOf(scope: TenantScope, parcelId: string): Promise<Pick<NewParcelEnd, 'source'> | null>;
}
