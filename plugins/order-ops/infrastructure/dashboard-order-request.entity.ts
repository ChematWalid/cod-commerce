import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './tenant-checks';

/**
 * The `dashboard_order_request` row: one claimed idempotency key of a dashboard create or duplicate, per business
 * (D4300). `codOrderId` stays null only inside the claiming transaction; no foreign key reaches `cod_order` (D4100).
 *
 * shortcut: keys never expire, add a 30-day purge if the table passes 1M rows.
 */
@Entity('dashboard_order_request')
@Check('CHK_dashboard_order_request_business', BUSINESS_WIDE_CHECK)
@Index('UQ_dashboard_order_request_key', ['businessId', 'key'], { unique: true })
export class DashboardOrderRequestEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'uuid' })
  key!: string;

  /** sha256 of the target and the body, so a key sent again with other details is refused. */
  @Column({ type: 'text' })
  bodyHash!: string;

  @Column({ type: 'bigint', nullable: true })
  codOrderId!: string | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
