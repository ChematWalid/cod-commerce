import { TenantEntity } from '@cod/plugin-tenancy';
import { Fulfillment, ProductVariant, StockMovement } from '@vendure/core';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from './core-id.column';

@Entity('goods_move')
@Check('CHK_goods_move_store', '"storeId" IS NOT NULL')
@Check('CHK_goods_move_units', '"units" <> 0')
@Check('CHK_goods_move_sale', '"units" < 0 OR "fulfilmentId" IS NOT NULL')
@Check('CHK_goods_move_cost', '"unitCost" IS NULL OR ("isCounted" AND "unitCost" >= 0)')
@Index('goods_move_order', ['businessId', 'storeId', 'codOrderId', 'variantId'])
export class GoodsMoveEntity extends TenantEntity {
  @PrimaryColumn({ ...CORE_ID_COLUMN, nullable: false })
  movementId!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  fulfilmentId!: string | null;

  @Column({ type: 'integer' })
  units!: number;

  @Column({ type: 'boolean' })
  isCounted!: boolean;

  @Column({ type: 'integer', nullable: true })
  unitCost!: number | null;

  @ManyToOne(() => StockMovement, { nullable: false })
  @JoinColumn({ name: 'movementId' })
  movement?: StockMovement;

  @ManyToOne(() => Fulfillment, { nullable: true })
  @JoinColumn({ name: 'fulfilmentId' })
  fulfilment?: Fulfillment | null;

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
}
