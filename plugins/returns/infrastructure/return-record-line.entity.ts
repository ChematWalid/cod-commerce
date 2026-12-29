import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { STORE_REQUIRED_CHECK } from './checks';
import { CORE_ID_COLUMN } from './core-id.column';
import { ReturnRecordEntity } from './return-record.entity';

/** The `return_record_line` row: where the expected units of one variant went; the three add up to them. */
@Entity('return_record_line')
@Check('CHK_return_record_line_store', STORE_REQUIRED_CHECK)
@Check('CHK_return_record_line_restock', '"restockQty" >= 0')
@Check('CHK_return_record_line_damaged', '"damagedQty" >= 0')
@Check('CHK_return_record_line_missing', '"missingQty" >= 0')
@Index('return_record_line_variant', ['businessId', 'returnId', 'variantId'], { unique: true })
export class ReturnRecordLineEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  returnId!: string;

  /** Null on an order recorded before its products were kept. */
  @Column({ ...CORE_ID_COLUMN, nullable: true })
  productId!: string | null;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'integer' })
  restockQty!: number;

  @Column({ type: 'integer' })
  damagedQty!: number;

  /** Expected but never arrived. */
  @Column({ type: 'integer' })
  missingQty!: number;

  @Column({ type: 'boolean', default: false })
  isPaidFirst!: boolean;

  @ManyToOne(() => ReturnRecordEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'returnId', referencedColumnName: 'id' },
  ])
  record?: ReturnRecordEntity;
}
