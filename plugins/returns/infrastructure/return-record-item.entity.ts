import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { STORE_REQUIRED_CHECK } from './checks';
import { CORE_ID_COLUMN } from './core-id.column';
import { ReturnRecordEntity } from './return-record.entity';

@Entity('return_record_item')
@Check('CHK_return_record_item_store', STORE_REQUIRED_CHECK)
@Check('CHK_return_record_item_quantity', '"quantity" > 0')
@Check('CHK_return_record_item_refused', '"refusedQuantity" BETWEEN 0 AND "quantity"')
@Index('return_record_item_return', ['businessId', 'returnId'])
@Index('return_record_item_plain', ['businessId', 'returnId', 'itemId'], {
  unique: true,
  where: '"componentId" IS NULL',
})
@Index('return_record_item_packed', ['businessId', 'returnId', 'componentId'], {
  unique: true,
  where: '"componentId" IS NOT NULL',
})
export class ReturnRecordItemEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  returnId!: string;

  /** The `cod_order_item`: a variant may be on a paid line and a gift line. No foreign key: R15's guard keeps it valid. */
  @Column({ type: 'bigint' })
  itemId!: string;

  @Column({ type: 'bigint', nullable: true })
  componentId!: string | null;

  /** Null on an order recorded before its products were kept. */
  @Column({ ...CORE_ID_COLUMN, nullable: true })
  productId!: string | null;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ type: 'integer', default: 0 })
  refusedQuantity!: number;

  @ManyToOne(() => ReturnRecordEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'returnId', referencedColumnName: 'id' },
  ])
  record?: ReturnRecordEntity;
}
