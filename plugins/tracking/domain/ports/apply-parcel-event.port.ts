import type {
  CarrierTrackingStatus,
  CodOrderState,
  ParcelEnd,
  ParcelEndCorrectedInput,
  ParcelEventSource,
  ParcelState,
  ParcelStatusChangedInput,
  TenantScope,
  TrackingStatus,
} from '@cod/shared';
import type { ParcelEventKind } from '../constants';
import type { HandMoves } from '../hand-moves';
import type { ParcelLoss } from '../loss';

/** One thing heard about a parcel, from a carrier, a member or the platform. */
export interface ParcelEventInput {
  readonly parcelId: string;
  /** Stable per event, so hearing it twice applies it once. */
  readonly eventKey: string;
  readonly occurredAt: Date;
  /** Null for a carrier word we do not map: kept as `rawStatus`, the parcel does not move. */
  readonly status: CarrierTrackingStatus | null;
  readonly rawStatus: string | null;
  readonly source: ParcelEventSource;
  /** Applies only to a parcel still at this stage. */
  readonly onlyFrom?: TrackingStatus;
  /** A carrier that says "now", heard again and again: applies only when it says something else than the last time. */
  readonly isCurrent?: true;
  readonly actorId?: number | null;
  readonly note?: string;
  readonly driverPhone?: string;
}

export interface MarkedLoss extends ParcelLoss {
  readonly parcelId: string;
  readonly actorId: number | null;
}

/** The parcel as tracking reads and moves it. */
export interface TrackedParcel {
  readonly id: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly orderId: string;
  readonly carrierAccountId: string;
  readonly state: ParcelState;
  readonly trackingStatus: TrackingStatus | null;
  readonly fulfilmentId: string | null;
  readonly dispatchedAt: Date | null;
  readonly lastEventAt: Date | null;
  /** The carrier's last word for the stage. */
  readonly rawStatus: string | null;
  /** When the carrier said it no longer has the parcel. */
  readonly carrierDeletedAt: Date | null;
  /** When the carrier last contradicted the recorded end. */
  readonly disputedAt: Date | null;
  /** When the carrier last said something new of the parcel, by our clock. */
  readonly lastReportedAt: Date | null;
  /** When we stopped asking about it, long after it ended. */
  readonly checksStoppedAt: Date | null;
  /** When a member took back an end the carrier had told; null once the parcel is told to be at a stage again. */
  readonly reopenedAt: Date | null;
}

export interface TrackedParcels {
  find(scope: TenantScope, id: string): Promise<TrackedParcel | null>;
  /** Locks the parcel's row; the order's row is locked first (`ORDER_LOCK_ORDER`). */
  lock(scope: TenantScope, id: string): Promise<TrackedParcel | null>;
  update(
    scope: TenantScope,
    id: string,
    patch: {
      trackingStatus?: TrackingStatus;
      lastEventAt?: Date;
      rawStatus?: string;
      carrierDeletedAt?: null;
      unknownChecks?: 0;
      lastReportedAt?: Date;
      disputedAt?: Date | null;
      checksStoppedAt?: null;
      reopenedAt?: Date | null;
      nextCheckAt?: null;
    },
  ): Promise<void>;
}

/** The carrier account a parcel went with; null once unknown. */
export interface ParcelAccounts {
  of(scope: TenantScope, accountId: string): Promise<HandMoves | null>;
}

/** What members have asked of the parcel's carrier. */
export interface OpenParcelActions {
  /** Whether an undispatch or a validation of the parcel is still open; a refresh changes nothing by itself. */
  hasOpenChange(scope: TenantScope, parcelId: string): Promise<boolean>;
}

/** A new history row. */
export interface ParcelHistoryRow {
  readonly parcelId: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly kind: ParcelEventKind;
  readonly status: TrackingStatus | null;
  readonly rawStatus: string | null;
  readonly occurredAt: Date;
  readonly source: ParcelEventSource;
  readonly actorId: number | null;
  readonly note: string | null;
  readonly driverPhone: string | null;
}

export interface ParcelHistory {
  /** Records the key; false when the parcel had it already. The caller holds the parcel's row lock. */
  claim(scope: TenantScope, parcel: TrackedParcel, eventKey: string): Promise<boolean>;
  append(scope: TenantScope, row: ParcelHistoryRow): Promise<void>;
}

/** The copies on the order's read model. */
export interface TrackedOrderCopy {
  trackingStatus?: TrackingStatus;
  rawTrackingStatus?: string;
  trackingStatusSince?: Date;
  lateSince?: null;
  deliveredAt?: Date;
  returnedAt?: Date;
  lostAt?: Date;
  endId?: string;
  hasCourierNotes?: true;
}

export interface EndedBy {
  readonly source: ParcelEventSource;
  readonly actorId: number | null;
}

/** The order of a parcel whose recorded end was wrong. */
export interface ReopenedOrders {
  /** Takes the copies of the end back; the parcel is at `trackingStatus` again. */
  takeBackEnd(
    scope: TenantScope,
    codOrderId: string,
    before: { readonly trackingStatus: TrackingStatus; readonly trackingStatusSince: Date },
  ): Promise<void>;
  /** A Delivered or Returned order is Shipped again; any other is left alone. */
  reopen(scope: TenantScope, parcel: TrackedParcel, by: EndedBy): Promise<void>;
}

export interface TrackedOrders {
  /** Takes the order's row lock. */
  lock(scope: TenantScope, parcel: TrackedParcel): Promise<void>;
  copy(scope: TenantScope, codOrderId: string, copy: TrackedOrderCopy): Promise<void>;
  statusOf(scope: TenantScope, parcel: TrackedParcel): Promise<CodOrderState | null>;
  /** Moves the order to Delivered or, once its parcel came back or is lost, to Returned; one no longer Shipped is left alone. */
  finish(scope: TenantScope, parcel: TrackedParcel, to: ParcelEnd, by: EndedBy): Promise<void>;
}

export interface ParcelEvents {
  statusChanged(scope: TenantScope, payload: ParcelStatusChangedInput): Promise<void>;
  endCorrected(scope: TenantScope, payload: ParcelEndCorrectedInput): Promise<void>;
}

export interface ParcelEndActivity {
  markedLost(scope: TenantScope, parcel: TrackedParcel): Promise<void>;
  corrected(scope: TenantScope, parcel: TrackedParcel): Promise<void>;
}

export interface ScopedTransactions {
  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T>;
}
