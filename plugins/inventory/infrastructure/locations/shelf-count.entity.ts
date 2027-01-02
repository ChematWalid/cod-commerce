import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from '../core-id.column';
import { InventoryItemEntity } from '../inventory-item.entity';
import { InventoryLocationEntity } from './inventory-location.entity';

@Entity('shelf_count')
@Check('CHK_shelf_count_store', '"storeId" IS NOT NULL')
@Check('CHK_shelf_count_figures', '"lastCount" >= 0 AND "mendedSinceCount" >= 0')
@Index('shelf_count_scope', ['businessId', 'storeId', 'variantId', 'locationId'], { unique: true })
export class ShelfCountEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'bigint' })
  locationId!: string;

  @Column({ type: 'integer', default: 0 })
  lastCount!: number;

  @Column({ type: 'integer', default: 0 })
  mendedSinceCount!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastCountAt!: Date;

  @ManyToOne(() => InventoryItemEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'variantId', referencedColumnName: 'variantId' },
  ])
  item?: InventoryItemEntity;

  @ManyToOne(() => InventoryLocationEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'locationId', referencedColumnName: 'id' },
  ])
  location?: InventoryLocationEntity;
}
