import type { DispatchReason, ParcelState, SentOrder, TrackingStatus } from '@cod/shared';
import { LIVE_PARCEL_STATES, type NeverSentBy } from './constants';

/** A parcel as stored (D5108): one attempt to hand an order to a carrier. */
export interface ParcelRecord {
  readonly id: string;
  readonly storeId: string;
  readonly codOrderId: string;
  /** The Vendure order. */
  readonly orderId: string;
  readonly carrierAccountId: string;
  readonly batchId: string;
  readonly reference: string;
  readonly state: ParcelState;
  readonly reason: DispatchReason | null;
  readonly reasonDetail: string | null;
  readonly trackingNumber: string | null;
  readonly carrierParcelId: string | null;
  /** When a lookup last asked about a failed parcel the carrier may have, answered or not. */
  readonly lookupAt: Date | null;
  /** The number a lookup found for a failed parcel the carrier may have; not the parcel's own until taken over. */
  readonly foundNumber: string | null;
  readonly neverSentAt: Date | null;
  readonly neverSentBy: NeverSentBy | null;
  readonly sentOrder: SentOrder | null;
  /** The order made for this parcel once its own could no longer follow it. */
  readonly ownOrderId: string | null;
  readonly trackingStatus: TrackingStatus | null;
  readonly fulfilmentId: string | null;
  readonly openingAllowed: boolean;
  readonly inputHash: string | null;
  /** The login the last create went to (`loginStampOf`); null before the first one. */
  readonly loginStamp: string | null;
  readonly attempts: number;
  readonly callStartedAt: Date | null;
  readonly claimedUntil: Date | null;
  readonly nextAttemptAt: Date | null;
  readonly createdAt: Date;
  readonly stateAt: Date;
  readonly dispatchedAt: Date | null;
  /** The newest applied event's time; null before the first, when `dispatchedAt` stands for it. */
  readonly lastEventAt: Date | null;
  /** The carrier's own word for the stage. */
  readonly rawStatus: string | null;
  readonly undispatchedAt: Date | null;
  /** When the carrier is asked about the parcel next; null is as soon as possible (P5.S5). */
  readonly nextCheckAt: Date | null;
  readonly lastCheckedAt: Date | null;
  readonly failedChecks: number;
  readonly unknownChecks: number;
  /** When the carrier said it no longer carries the parcel; it is not asked for again. */
  readonly carrierDeletedAt: Date | null;
  readonly lastReportedAt: Date | null;
  readonly checksStoppedAt: Date | null;
  readonly reopenedAt: Date | null;
  readonly disputedAt: Date | null;
}

/** Whether the parcel is at the carrier, or may soon be: an order has one such parcel at most (D5109). */
export const isLiveParcel = ({ state }: Pick<ParcelRecord, 'state'>): boolean =>
  (LIVE_PARCEL_STATES as readonly ParcelState[]).includes(state);

/** Whether the parcel reached the buyer; its stage never changes again. */
export const isDeliveredParcel = ({ state, trackingStatus }: Pick<ParcelRecord, 'state' | 'trackingStatus'>): boolean =>
  state === 'dispatched' && trackingStatus === 'delivered';

/** The parcel an order shows: the live one, which an older one taken over may be, else the newest. */
export const shownParcelOf = <P extends Pick<ParcelRecord, 'state'>>(newestFirst: readonly P[]): P | undefined =>
  newestFirst.find(isLiveParcel) ?? newestFirst[0];

/** What a dispatch sets when it opens a parcel; the call's mark, hash, login and goods come with a reused reference (B1). */
export type NewParcel = Pick<
  ParcelRecord,
  'id' | 'storeId' | 'codOrderId' | 'orderId' | 'carrierAccountId' | 'batchId' | 'reference'
> &
  Partial<Pick<ParcelRecord, 'callStartedAt' | 'inputHash' | 'loginStamp' | 'fulfilmentId'>>;

export type SentParcel = Required<Omit<NewParcel, 'callStartedAt'>> &
  Pick<ParcelRecord, 'trackingNumber' | 'carrierParcelId' | 'trackingStatus' | 'openingAllowed' | 'reasonDetail'>;

type Fixed = 'id' | 'storeId' | 'codOrderId' | 'orderId' | 'carrierAccountId' | 'batchId' | 'reference' | 'createdAt';
/** What may change on a parcel; which order, account and reference it is never do. */
export type ParcelPatch = Partial<Omit<ParcelRecord, Fixed>>;
