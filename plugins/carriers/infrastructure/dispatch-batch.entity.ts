import { TenantEntity } from '@cod/plugin-tenancy';
import type { DispatchFailure } from '@cod/shared';
import { Check, Column, Entity, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './checks';

/** The `dispatch_batch` row (D5109): one dispatch request, store-less as its orders may span stores. */
@Entity('dispatch_batch')
@Check('CHK_dispatch_batch_business', BUSINESS_WIDE_CHECK)
export class DispatchBatchEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  /** The account the request named; null when each order goes with its own (`dispatchRequestSchema.agentId`). */
  @Column({ type: 'bigint', nullable: true })
  carrierAccountId!: string | null;

  /** The administrator who dispatched; null for a superadmin. */
  @Column({ type: 'bigint', nullable: true })
  requestedById!: string | null;

  @Column({ type: 'jsonb' })
  preflightFailures!: readonly DispatchFailure[];

  /** The parcels this batch lists, an already live one of an earlier batch included. */
  @Column({ type: 'bigint', array: true })
  parcelIds!: string[];

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
