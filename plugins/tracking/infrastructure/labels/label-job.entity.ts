import { TenantEntity } from '@cod/plugin-tenancy';
import type { ExportJobStatus } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

/**
 * The `parcel_label_job` row (D5217): one PDF of labels asked for, `queued → running → done/failed` (pattern of
 * `order_export_job`). No `storeId`: one PDF may hold parcels of several stores.
 */
@Entity('parcel_label_job')
@Check('CHK_parcel_label_job_status', `"status" IN ('queued', 'running', 'done', 'failed')`)
// The reconciler's scan for jobs that were lost.
@Index('parcel_label_job_open', ['updatedAt', 'id'], { where: `"status" IN ('queued', 'running')` })
export class LabelJobEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  status!: ExportJobStatus;

  /** Public ids, in the order their pages are printed. */
  @Column({ type: 'jsonb' })
  orderIds!: readonly string[];

  @Column({ type: 'bigint' })
  requestedByUserId!: string;

  @Column({ type: 'bigint' })
  requestedChannelId!: string;

  /** Why it failed. */
  @Column({ type: 'text', nullable: true })
  errorCode!: string | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
