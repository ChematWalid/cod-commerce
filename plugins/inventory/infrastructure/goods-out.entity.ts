import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from './core-id.column';
import { InventoryItemEntity } from './inventory-item.entity';

@Entity('goods_out')
@Check('CHK_goods_out_store', '"storeId" IS NOT NULL')
@Check('CHK_goods_out_quantity', '"outQty" >= 0')
@Check('CHK_goods_out_lost', '"journalledLost" >= 0')
@Check('CHK_goods_out_cost', '"unitCost" >= 0')
@Index('goods_out_order_variant', ['businessId', 'codOrderId', 'variantId'], { unique: true })
@Index('goods_out_scope', ['businessId', 'storeId', 'codOrderId', 'variantId'], { unique: true })
export class GoodsOutEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'bigint', nullable: true })
  parcelId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  carrierAccountId!: string | null;

  @Column({ type: 'integer', default: 0 })
  outQty!: number;

  @Column({ type: 'integer', default: 0 })
  journalledNet!: number;

  @Column({ type: 'integer', default: 0 })
  journalledLost!: number;

  @Column(CORE_ID_COLUMN)
  countedSinceMovementId!: string;

  @Column({ type: 'integer', nullable: true })
  unitCost!: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  dispatchedAt!: Date | null;

  @ManyToOne('cod_order', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'id' },
  ])
  order?: unknown;

  @ManyToOne('parcel', { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'parcelId', referencedColumnName: 'id' },
  ])
  parcel?: unknown;

  @ManyToOne('carrier_account', { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'carrierAccountId', referencedColumnName: 'id' },
  ])
  carrierAccount?: unknown;

  @ManyToOne(() => InventoryItemEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'variantId', referencedColumnName: 'variantId' },
  ])
  item?: InventoryItemEntity;
}
