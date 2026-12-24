import { TenantEntity } from '@cod/plugin-tenancy';
import {
  PARCEL_ACTION_KINDS,
  PARCEL_ACTION_STATUSES,
  type ParcelActionKind,
  type ParcelActionStatus,
} from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { ParcelActionOutcome } from '../domain/parcel-action';
import { oneOf } from './checks';

/**
 * The `parcel_action` row (D5206): one thing asked of the carrier for one parcel. While it is open it is the job's
 * state and, for an undispatch or a validate, the lock that keeps others off the parcel.
 */
@Entity('parcel_action')
@Check('CHK_parcel_action_store', '"storeId" IS NOT NULL')
@Check('CHK_parcel_action_kind', oneOf('kind', PARCEL_ACTION_KINDS))
@Check('CHK_parcel_action_status', oneOf('status', PARCEL_ACTION_STATUSES))
// One open change and one open refresh per parcel, whatever two requests do at once.
@Index('parcel_action_open_change', ['businessId', 'parcelId'], {
  unique: true,
  where: `"status" = 'open' AND "kind" <> 'refresh'`,
})
@Index('parcel_action_open_refresh', ['businessId', 'parcelId'], {
  unique: true,
  where: `"status" = 'open' AND "kind" = 'refresh'`,
})
// The reconciler's scan for actions whose job was lost.
@Index('parcel_action_open', ['createdAt', 'groupId'], { where: `"status" = 'open'` })
@Index('parcel_action_batch', ['businessId', 'batchId'])
export class ParcelActionEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  batchId!: string;

  /** The actions one job runs share it: a cancel has its own, the rest of a batch one per account. */
  @Column({ type: 'bigint' })
  groupId!: string;

  @Column({ type: 'bigint' })
  parcelId!: string;

  @Column({ type: 'bigint' })
  carrierAccountId!: string;

  @Column({ type: 'text' })
  kind!: ParcelActionKind;

  @Column({ type: 'text' })
  status!: ParcelActionStatus;

  /** Why it is not `done`. */
  @Column({ type: 'text', nullable: true })
  code!: string | null;

  /** Runs started since it was opened, or since the carrier answered. */
  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  /** The running job's lease (B2). */
  @Column({ type: 'timestamptz', nullable: true })
  claimedUntil!: Date | null;

  /** When the job runs next, so the reconciler does not take it for lost (B2). */
  @Column({ type: 'timestamptz', nullable: true })
  nextAttemptAt!: Date | null;

  /** The carrier's answer until it is applied, so that applying it again asks the carrier nothing. */
  @Column({ type: 'jsonb', nullable: true })
  carrierOutcome!: ParcelActionOutcome | null;

  /** The administrator who asked; null for a superadmin. */
  @Column({ type: 'bigint', nullable: true })
  requestedById!: string | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  settledAt!: Date | null;
}
