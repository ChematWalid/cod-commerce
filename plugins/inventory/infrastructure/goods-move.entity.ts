import { TenantEntity } from '@cod/plugin-tenancy';
import { Fulfillment, ProductVariant, StockMovement } from '@vendure/core';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from './core-id.column';
import { InventoryItemEntity } from './inventory-item.entity';

@Entity('goods_move')
@Check('CHK_goods_move_store', '"storeId" IS NOT NULL')
@Check('CHK_goods_move_units', '"units" <> 0')
@Check('CHK_goods_move_counted', '"countedVariantId" IS NOT DISTINCT FROM CASE WHEN "isCounted" THEN "variantId" END')
@Check('CHK_goods_move_cost', '"unitCost" IS NULL OR ("isCounted" AND "unitCost" >= 0)')
@Index('goods_move_scope', ['businessId', 'storeId', 'movementId'], { unique: true })
@Index('goods_move_order', ['businessId', 'storeId', 'codOrderId', 'variantId'])
export class GoodsMoveEntity extends TenantEntity {
  @PrimaryColumn({ ...CORE_ID_COLUMN, nullable: false })
  movementId!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column(CORE_ID_COLUMN)
  fulfilmentId!: string;

  @Column({ type: 'integer' })
  units!: number;

  @Column({ type: 'boolean' })
  isCounted!: boolean;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  countedVariantId!: string | null;

  @Column({ type: 'integer', nullable: true })
  unitCost!: number | null;

  @Column({ type: 'integer', default: 0 })
  shelfCounts!: number;

  @Column({ type: 'integer', nullable: true })
  retakenCounts!: number | null;

  @Column({ type: 'boolean', default: false })
  isTold!: boolean;

  @ManyToOne(() => StockMovement, { nullable: false })
  @JoinColumn({ name: 'movementId' })
  movement?: StockMovement;

  @ManyToOne(() => Fulfillment, { nullable: false })
  @JoinColumn({ name: 'fulfilmentId' })
  fulfilment?: Fulfillment;

  @ManyToOne('cod_order', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'id' },
  ])
  order?: unknown;

  @ManyToOne(() => ProductVariant, { nullable: false })
  @JoinColumn({ name: 'variantId' })
  variant?: ProductVariant;

  @ManyToOne(() => InventoryItemEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'countedVariantId', referencedColumnName: 'variantId' },
  ])
  item?: InventoryItemEntity | null;
}
