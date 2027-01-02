import type { CorrectedParcelEnd, ParcelEnd, ParcelEventSource, TenantScope, TrackingStatus } from '@cod/shared';
import type { ParcelHistoryRow } from './apply-parcel-event.port';

export interface NewParcelEnd {
  readonly parcelId: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly end: ParcelEnd;
  readonly endedAt: Date;
  readonly recordedAt: Date;
  readonly source: ParcelEventSource;
  readonly rawStatus: string | null;
  readonly actorId: number | null;
  readonly reason: string | null;
  readonly stageBefore: TrackingStatus;
}

export type RecordedEnd = Pick<NewParcelEnd, 'end' | 'endedAt' | 'source' | 'rawStatus' | 'reason' | 'stageBefore'> & {
  readonly id: string;
};

export interface NewEndCorrection {
  readonly endId: string;
  readonly parcelId: string;
  readonly storeId: string;
  readonly to: CorrectedParcelEnd;
  readonly source: ParcelEventSource;
  readonly actorId: number | null;
  readonly note: string | null;
  readonly correctedAt: Date;
}

export type RecordedCorrection = Omit<NewEndCorrection, 'parcelId' | 'storeId'> & {
  readonly id: string;
  readonly from: ParcelEnd;
};

export interface ParcelEnds {
  record(scope: TenantScope, end: NewParcelEnd): Promise<string>;
  presentOf(scope: TenantScope, parcelId: string): Promise<RecordedEnd | null>;
  correct(scope: TenantScope, correction: NewEndCorrection): Promise<void>;
  correctionsOf(scope: TenantScope, parcelId: string): Promise<readonly RecordedCorrection[]>;
  memberOverruledCarrier(scope: TenantScope, parcelId: string): Promise<boolean>;
  lastCorrectedAt(scope: TenantScope, parcelIds: readonly string[]): Promise<ReadonlyMap<string, Date>>;
  correctedWithWord(
    scope: TenantScope,
    parcelId: string,
    rawStatus: string,
  ): Promise<{ readonly endedAt: Date } | null>;
}

export type HeardRow = ParcelHistoryRow & { readonly recordedAt: Date };
export type HeardWord = Pick<HeardRow, 'parcelId' | 'rawStatus' | 'recordedAt'>;

export interface HeardOfParcel {
  wordsOf(scope: TenantScope, parcelIds: readonly string[]): Promise<readonly HeardWord[]>;
  inOrderHeard(scope: TenantScope, parcelId: string): Promise<readonly HeardRow[]>;
  lastSaidAt(scope: TenantScope, parcelId: string): Promise<Date | null>;
}
