import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { ParcelOut } from '../../domain/locations/found-units';
import { InventoryLocationEntity } from './inventory-location.entity';

@Entity('parcel_origin')
@Check('CHK_parcel_origin_store', '"storeId" IS NOT NULL')
@Index('parcel_origin_parcel', ['businessId', 'storeId', 'parcelId'], { unique: true })
@Index('parcel_origin_location', ['businessId', 'storeId', 'locationId'])
export class ParcelOriginEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'bigint' })
  parcelId!: string;

  @Column({ type: 'bigint' })
  locationId!: string;

  @Column({ type: 'jsonb', nullable: true })
  outs!: readonly ParcelOut[] | null;

  @ManyToOne('parcel', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'codOrderId' },
    { name: 'parcelId', referencedColumnName: 'id' },
  ])
  parcel?: unknown;

  @ManyToOne(() => InventoryLocationEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'locationId', referencedColumnName: 'id' },
  ])
  location?: InventoryLocationEntity;
}
