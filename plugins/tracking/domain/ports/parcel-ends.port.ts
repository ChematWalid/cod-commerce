import type { ParcelEnd, ParcelEventSource, TenantScope, TrackingStatus } from '@cod/shared';
import type { ParcelHistoryRow } from './apply-parcel-event.port';

export interface NewParcelEnd {
  readonly parcelId: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly end: ParcelEnd;
  readonly endedAt: Date;
  readonly source: ParcelEventSource;
  readonly rawStatus: string | null;
  readonly actorId: number | null;
  readonly reason: string | null;
  readonly stageBefore: TrackingStatus;
}

export type RecordedEnd = Pick<NewParcelEnd, 'source'> & { readonly id: string };

export interface ParcelEnds {
  record(scope: TenantScope, end: NewParcelEnd): Promise<string>;
  presentOf(scope: TenantScope, parcelId: string): Promise<RecordedEnd | null>;
}

export interface HeardOfParcel {
  inOrderHeard(scope: TenantScope, parcelId: string): Promise<readonly ParcelHistoryRow[]>;
}
