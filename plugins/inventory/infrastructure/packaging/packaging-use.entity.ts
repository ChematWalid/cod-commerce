import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { PackagingStage } from '../../domain/packaging/packaging-stage';
import { PackagingEntity } from './packaging.entity';

@Entity('packaging_use')
@Check('CHK_packaging_use_store', '"storeId" IS NOT NULL')
@Check('CHK_packaging_use_cost', '"unitCost" >= 0')
@Check('CHK_packaging_use_stage', `"journalledStage" IN ('unsent', 'away', 'restocked', 'damaged', 'lost')`)
@Index('packaging_use_scope', ['businessId', 'storeId', 'codOrderId', 'packagingId'], { unique: true })
@Index('packaging_use_packaging', ['businessId', 'storeId', 'packagingId', 'journalledStage'])
export class PackagingUseEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'bigint' })
  packagingId!: string;

  @Column({ type: 'boolean' })
  isWanted!: boolean;

  @Column({ type: 'integer', nullable: true })
  unitCost!: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  costFilledAt!: Date | null;

  @Column({ type: 'text', default: 'unsent' })
  journalledStage!: PackagingStage;

  @ManyToOne('cod_order', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'id' },
  ])
  order?: unknown;

  @ManyToOne(() => PackagingEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'packagingId', referencedColumnName: 'id' },
  ])
  packaging?: PackagingEntity;
}
