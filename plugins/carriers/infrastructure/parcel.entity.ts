import { TenantEntity } from '@cod/plugin-tenancy';
import { type DispatchReason, PARCEL_STATES, type ParcelState, type TrackingStatus } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { LIVE_PARCEL_STATES } from '../domain/constants';
import { oneOf } from './checks';

const LIVE = oneOf('state', LIVE_PARCEL_STATES);

/**
 * The `parcel` row (D5108): one attempt to hand an order to a carrier. It owns the tracking number and `dispatchedAt`;
 * `cod_order` holds copies (D5119). `state` is our dispatch lifecycle, `trackingStatus` where the parcel is.
 */
@Entity('parcel')
@Check('CHK_parcel_store', '"storeId" IS NOT NULL')
@Check('CHK_parcel_state', oneOf('state', PARCEL_STATES))
// Decides two dispatches of one order at once (D5109).
@Index('parcel_live_order', ['businessId', 'codOrderId'], { unique: true, where: LIVE })
// Live only: a private courier's number is the order number, so a failed parcel must not block the next (D5120).
@Index('parcel_live_tracking', ['businessId', 'carrierAccountId', 'trackingNumber'], { unique: true, where: LIVE })
// An order's parcels whatever their state: a dispatch reads the failed ones too, for an unanswered call (B1).
@Index('parcel_order', ['businessId', 'codOrderId'])
// The reconciler's scan for parcels whose job was lost.
@Index('parcel_dispatching', ['state', 'stateAt'], { where: `"state" = 'dispatching'` })
export class ParcelEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  /** The Vendure order. */
  @Column({ type: 'bigint' })
  orderId!: string;

  @Column({ type: 'bigint' })
  carrierAccountId!: string;

  @Column({ type: 'bigint' })
  batchId!: string;

  /** What the carrier is given to know this parcel by; a dispatch after an unanswered call reuses it (D5113). */
  @Column({ type: 'text' })
  reference!: string;

  @Column({ type: 'text' })
  state!: ParcelState;

  /** Why the dispatch failed. */
  @Column({ type: 'text', nullable: true })
  reason!: DispatchReason | null;

  @Column({ type: 'text', nullable: true })
  reasonDetail!: string | null;

  @Column({ type: 'text', nullable: true })
  trackingNumber!: string | null;

  /** When a lookup last asked the carrier about a `failed` parcel, answered or not; spaces the next one. */
  @Column({ type: 'timestamptz', nullable: true })
  lookupAt!: Date | null;

  /** The number a lookup found for a `failed` parcel the carrier may have, so reports of others pass it by. */
  @Column({ type: 'text', nullable: true })
  foundNumber!: string | null;

  /** The carrier's own id, when it has one beside the tracking number. */
  @Column({ type: 'text', nullable: true })
  carrierParcelId!: string | null;

  @Column({ type: 'text', nullable: true })
  trackingStatus!: TrackingStatus | null;

  /** The Vendure fulfilment the worker opened (D5110). */
  @Column({ type: 'bigint', nullable: true })
  fulfilmentId!: string | null;

  /** What the carrier was told; false until the first call. */
  @Column({ type: 'boolean' })
  openingAllowed!: boolean;

  /**
   * The hash of the `ParcelInput` of the oldest create that may have made a parcel, then of the one accepted, so a
   * parcel found later is known to be this order as it was (B1, issue 691).
   */
  @Column({ type: 'text', nullable: true })
  inputHash!: string | null;

  /** A hash that names the login the last create went to, never a credential: another login cannot tell of it (B1). */
  @Column({ type: 'text', nullable: true })
  loginStamp!: string | null;

  /** Carrier calls started, not job runs (B2). */
  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  /**
   * Committed before each create and left alone by a lookup; only a definite rejection clears it, so a failed parcel
   * holding it is unanswered (B1).
   */
  @Column({ type: 'timestamptz', nullable: true })
  callStartedAt!: Date | null;

  /** The running job's lease (B2). */
  @Column({ type: 'timestamptz', nullable: true })
  claimedUntil!: Date | null;

  /**
   * When a requeued job runs next, so the reconciler does not take it for lost (B2). On a `failed` parcel the carrier
   * may have: when the carrier last answered whether it has it (issue 662).
   */
  @Column({ type: 'timestamptz', nullable: true })
  nextAttemptAt!: Date | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  /** When `state` last changed. */
  @Column({ type: 'timestamptz' })
  stateAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  dispatchedAt!: Date | null;

  /* Tracking (P5.S2): written only through its `applyParcelEvent` and undispatch. */

  @Column({ type: 'timestamptz', nullable: true })
  lastEventAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  rawStatus!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  undispatchedAt!: Date | null;
}
