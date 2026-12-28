import type {
  CarrierTrackingStatus,
  CountedSince,
  OrderListQuery,
  ParcelCheck,
  ParcelEventOutcome,
  TrackingListPage,
  TrackingRow,
  TrackingStatus,
} from '@cod/shared';
import type { AskedCorrection, Silence } from '../end-correction';
import type { HandMoves } from '../hand-moves';
import type { ParcelLoss } from '../loss';
import type { ParcelHistoryRow, TrackedParcel } from './apply-parcel-event.port';
import type { RecordedCorrection, RecordedEnd } from './parcel-ends.port';

/** The tracking filters in the order list's terms; each status set narrows on its own. */
export interface TrackedFilter {
  readonly statusSets: readonly (readonly TrackingStatus[])[];
  readonly late?: boolean;
  readonly payout?: 'awaiting' | 'paid' | 'withdrawn';
  readonly carrierAccountIds?: readonly string[];
  readonly dispatchedFrom?: Date;
  readonly dispatchedBefore?: Date;
  readonly number?: string;
}

export interface TrackedSearch {
  readonly orders: OrderListQuery;
  readonly tracking: TrackedFilter;
}

/** What only the drawer shows of an order. */
export interface TrackedOrderText {
  readonly address: string | null;
  readonly buyerNote: string | null;
}

/** A row and what the drawer adds to it. */
export interface TrackedOrder {
  readonly row: TrackingRow;
  readonly text: TrackedOrderText;
  /** What the member must check on the live parcel. */
  readonly check: ParcelCheck | null;
  /** The live parcel; null for one no longer at a carrier. */
  readonly parcel: Pick<TrackedParcel, 'carrierDeletedAt' | 'lastReportedAt' | 'disputedAt' | 'reopenedAt'> | null;
  readonly capabilities: HandMoves & { readonly validation: boolean; readonly undispatch: boolean };
}

export interface NamedCorrection extends RecordedCorrection {
  readonly by: string | null;
  readonly countedSince: readonly CountedSince[];
}

/** How the order's live parcel ended, and what was wrong about it before. */
export interface TrackedEnds {
  readonly end: RecordedEnd | null;
  readonly corrections: readonly NamedCorrection[];
  /** What correcting the loss would leave as counted. */
  readonly countedSince: readonly CountedSince[];
  readonly silence: Silence;
}

/** What the caller may do to one parcel. The last three follow the order actions' reach (D5216), assignment included. */
export interface TrackingGrants {
  readonly update: boolean;
  readonly deliver: boolean;
  readonly markLost: boolean;
  readonly correctEnd: boolean;
  readonly reverseReturns: boolean;
  readonly dispatch: boolean;
  readonly print: boolean;
  readonly refresh: boolean;
}

/** The dispatched orders as the caller's `tracking.view` and `tracking.view-all` reach them. */
export interface TrackingReads<Ctx> {
  page(ctx: Ctx, search: TrackedSearch): Promise<TrackingListPage>;
  count(ctx: Ctx, search: TrackedSearch, cap: number): Promise<number>;
  /** Null for an order out of reach, unknown, or not at a carrier. */
  one(ctx: Ctx, codOrderId: string): Promise<TrackedOrder | null>;
  /** The history of the order's live parcel. */
  history(ctx: Ctx, codOrderId: string): Promise<readonly ParcelHistoryRow[]>;
  ends(ctx: Ctx, codOrderId: string): Promise<TrackedEnds>;
  grants(ctx: Ctx, row: Pick<TrackingRow, 'id' | 'storeId'>): Promise<TrackingGrants>;
}

/** The staff's way into the event path. */
export interface StaffParcels<Ctx> {
  /** Applies the stage to the order's live parcel as the caller's event. */
  set(ctx: Ctx, codOrderId: string, status: CarrierTrackingStatus): Promise<ParcelEventOutcome>;
  markLost(ctx: Ctx, codOrderId: string, loss: ParcelLoss): Promise<ParcelEventOutcome>;
  /** @throws {TrackingRefusalError} as `CorrectParcelEndService.correct` does. */
  correctEnd(ctx: Ctx, asked: Omit<AskedCorrection, 'actorId'>): Promise<void>;
  /**
   * Brings an order left open to Delivered as the caller, its parcel being delivered.
   *
   * @throws {TrackingRefusalError} when it cannot be.
   */
  closeOrder(ctx: Ctx, codOrderId: string): Promise<void>;
}
