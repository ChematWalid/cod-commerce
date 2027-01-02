import { TenantEntity } from '@cod/plugin-tenancy';
import { ProductVariant } from '@vendure/core';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from './core-id.column';

@Entity('inventory_item')
@Check('CHK_inventory_item_store', '"storeId" IS NOT NULL')
@Check('CHK_inventory_item_damaged', '"damagedQty" >= 0')
@Check('CHK_inventory_item_low', '"lowQuantity" >= 0')
@Check('CHK_inventory_item_cost', '"unitCost" >= 0')
@Index('inventory_item_variant', ['variantId'], { unique: true })
@Index('inventory_item_scope', ['businessId', 'storeId', 'variantId'], { unique: true })
export class InventoryItemEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'integer', default: 0 })
  damagedQty!: number;

  @Column({ type: 'integer', default: 0 })
  shelfCounts!: number;

  @Column({ type: 'integer', default: 0 })
  damagedCounts!: number;

  @Column({ type: 'integer', default: 0 })
  lastWholeCount!: number;

  @Column({ type: 'integer', default: 0 })
  restartedAt!: number;

  @Column({ type: 'integer', nullable: true })
  lowQuantity!: number | null;

  @Column({ type: 'integer', nullable: true })
  unitCost!: number | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastWholeCountAt!: Date;

  @ManyToOne(() => ProductVariant, { nullable: false })
  @JoinColumn({ name: 'variantId' })
  variant?: ProductVariant;
}
