import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from '../core-id.column';
import { GoodsOutEntity } from '../goods-out.entity';
import { InventoryLocationEntity } from './inventory-location.entity';

@Entity('goods_lost_place')
@Check('CHK_goods_lost_place_store', '"storeId" IS NOT NULL')
@Check('CHK_goods_lost_place_units', '"units" > 0')
@Index('goods_lost_place_scope', ['businessId', 'storeId', 'codOrderId', 'variantId', 'locationId'], { unique: true })
@Index('goods_lost_place_location', ['businessId', 'storeId', 'locationId'])
export class GoodsLostPlaceEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'bigint' })
  locationId!: string;

  @Column({ type: 'integer' })
  units!: number;

  @Column({ type: 'integer', default: 0 })
  shelfCounts!: number;

  @ManyToOne(() => GoodsOutEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'codOrderId' },
    { name: 'variantId', referencedColumnName: 'variantId' },
  ])
  goods?: GoodsOutEntity;

  @ManyToOne(() => InventoryLocationEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'locationId', referencedColumnName: 'id' },
  ])
  location?: InventoryLocationEntity;
}
