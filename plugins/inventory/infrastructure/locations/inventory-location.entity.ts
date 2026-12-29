import { TenantEntity } from '@cod/plugin-tenancy';
import type { LocationKind, WilayaCode } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('inventory_location')
@Check('CHK_inventory_location_store', '"storeId" IS NOT NULL')
@Check('CHK_inventory_location_kind', `"kind" IN ('warehouse', 'shop', 'carrier_hub')`)
@Check('CHK_inventory_location_open', '"isOpen" = ("closedAt" IS NULL)')
@Check('CHK_inventory_location_default', 'NOT "isDefault" OR ("isOpen" AND "shipsFromHere")')
@Check('CHK_inventory_location_rest', 'NOT "holdsRest" OR "isOpen"')
@Index('inventory_location_default', ['businessId', 'storeId'], { unique: true, where: '"isDefault"' })
@Index('inventory_location_rest', ['businessId', 'storeId'], { unique: true, where: '"holdsRest"' })
@Index('inventory_location_scope', ['businessId', 'storeId', 'id'], { unique: true })
@Index('inventory_location_place', ['businessId', 'storeId', 'id', 'holdsRest', 'isOpen'], { unique: true })
export class InventoryLocationEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'text' })
  kind!: LocationKind;

  @Column({ type: 'text', nullable: true })
  wilayaCode!: WilayaCode | null;

  @Column({ type: 'text', nullable: true })
  address!: string | null;

  @Column({ type: 'boolean' })
  holdsRest!: boolean;

  @Column({ type: 'boolean' })
  isDefault!: boolean;

  @Column({ type: 'boolean' })
  shipsFromHere!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt!: Date | null;

  @Column({ type: 'boolean' })
  isOpen!: boolean;
}
