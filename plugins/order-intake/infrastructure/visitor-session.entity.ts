import { TenantEntity } from '@cod/plugin-tenancy';
import type { Attribution } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { STORE_REQUIRED_CHECK } from './store-required';

/**
 * The `visitor_session` row (D3417): one per business, store and device, with when the device was first and last seen
 * and where its session came from (the landing path, the external referrer and the D3420 attribution of its first
 * page view). Written only by the flush of page views, as an upsert, and deleted 90 days after the device was last
 * seen (D3483, through the `(businessId, lastSeenAt)` index); columns follow the read model's quoted camelCase.
 */
@Entity('visitor_session')
@Check('CHK_visitor_session_store', STORE_REQUIRED_CHECK)
@Index(['businessId', 'storeId', 'deviceId'], { unique: true })
@Index(['businessId', 'lastSeenAt'])
export class VisitorSessionEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'uuid' })
  deviceId!: string;

  @Column({ type: 'timestamptz' })
  firstSeenAt!: Date;

  @Column({ type: 'timestamptz' })
  lastSeenAt!: Date;

  @Column({ type: 'text' })
  landingPath!: string;

  @Column({ type: 'text', nullable: true })
  referrer!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  attribution!: Attribution | null;
}
