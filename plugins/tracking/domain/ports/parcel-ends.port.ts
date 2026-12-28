import type { CorrectedParcelEnd, ParcelEnd, ParcelEventSource, TenantScope, TrackingStatus } from '@cod/shared';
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
  /** The parcel's one end without a correction. */
  presentOf(scope: TenantScope, parcelId: string): Promise<RecordedEnd | null>;
  correct(scope: TenantScope, correction: NewEndCorrection): Promise<void>;
  /** Oldest first. */
  correctionsOf(scope: TenantScope, parcelId: string): Promise<readonly RecordedCorrection[]>;
  /** Whether a member corrected an end the carrier had told of this parcel. */
  memberOverruledCarrier(scope: TenantScope, parcelId: string): Promise<boolean>;
  /** The last corrected end that the carrier had told with the word `rawStatus`. */
  correctedWithWord(
    scope: TenantScope,
    parcelId: string,
    rawStatus: string,
  ): Promise<{ readonly endedAt: Date } | null>;
}

export interface HeardOfParcel {
  inOrderHeard(scope: TenantScope, parcelId: string): Promise<readonly ParcelHistoryRow[]>;
  /** When the newest thing the carrier said of the parcel happened. */
  lastSaidAt(scope: TenantScope, parcelId: string): Promise<Date | null>;
}
