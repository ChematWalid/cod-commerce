import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from '../core-id.column';
import { InventoryItemEntity } from '../inventory-item.entity';
import { InventoryLocationEntity } from './inventory-location.entity';

@Entity('inventory_elsewhere')
@Check('CHK_inventory_elsewhere_store', '"storeId" IS NOT NULL')
@Check('CHK_inventory_elsewhere_quantity', '"quantity" > 0')
@Check('CHK_inventory_elsewhere_place', 'NOT "holdsRest" AND "isOpen"')
@Index('inventory_elsewhere_scope', ['businessId', 'storeId', 'variantId', 'locationId'], { unique: true })
@Index('inventory_elsewhere_location', ['businessId', 'storeId', 'locationId'])
export class InventoryElsewhereEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'bigint' })
  locationId!: string;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ type: 'boolean', default: false })
  holdsRest!: boolean;

  @Column({ type: 'boolean', default: true })
  isOpen!: boolean;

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
    { name: 'holdsRest', referencedColumnName: 'holdsRest' },
    { name: 'isOpen', referencedColumnName: 'isOpen' },
  ])
  location?: InventoryLocationEntity;
}
