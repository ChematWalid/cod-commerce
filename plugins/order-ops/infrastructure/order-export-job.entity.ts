import { TenantEntity } from '@cod/plugin-tenancy';
import type { ExportJobStatus } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { EXPORT_ERROR_CODE_MAX_LENGTH, EXPORT_WORD_MAX_LENGTH } from '../domain/constants';
import { STORE_REQUIRED_CHECK } from './tenant-checks';

/**
 * The `order_export_job` row (D4207): one export of a store's orders, `queued → running → done/failed` (copy of
 * catalog-import's `catalog_export_job`). `request` holds what the worker writes again (`orderExportJobRequestSchema`):
 * the template, the store's list query, the translated header and the place-name script.
 */
@Entity('order_export_job')
@Check('CHK_order_export_job_store', STORE_REQUIRED_CHECK)
@Index(['businessId', 'storeId', 'createdAt'])
@Index(['status', 'updatedAt'])
export class OrderExportJobEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: EXPORT_WORD_MAX_LENGTH })
  status!: ExportJobStatus;

  /** `xlsx` or `csv`. */
  @Column({ type: 'varchar', length: EXPORT_WORD_MAX_LENGTH })
  format!: string;

  @Column({ type: 'jsonb' })
  request!: unknown;

  @Column({ type: 'integer', default: 0 })
  rowCount!: number;

  @Column({ type: 'integer', nullable: true })
  actorAdministratorId!: number | null;

  @Column({ type: 'varchar', length: EXPORT_ERROR_CODE_MAX_LENGTH, nullable: true })
  errorCode!: string | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
