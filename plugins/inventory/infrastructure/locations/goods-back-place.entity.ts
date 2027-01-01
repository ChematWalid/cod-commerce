import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from '../core-id.column';
import { GoodsBackEntity } from '../goods-back.entity';
import { InventoryLocationEntity } from './inventory-location.entity';

@Entity('goods_back_place')
@Check('CHK_goods_back_place_store', '"storeId" IS NOT NULL')
@Check('CHK_goods_back_place_units', '"shelfMoved" <> 0')
@Index('goods_back_place_scope', ['businessId', 'storeId', 'returnId', 'variantId', 'locationId'], { unique: true })
@Index('goods_back_place_location', ['businessId', 'storeId', 'locationId'])
export class GoodsBackPlaceEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  returnId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'bigint' })
  locationId!: string;

  @Column({ type: 'integer' })
  shelfMoved!: number;

  @ManyToOne(() => GoodsBackEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'returnId', referencedColumnName: 'returnId' },
    { name: 'variantId', referencedColumnName: 'variantId' },
  ])
  goods?: GoodsBackEntity;

  @ManyToOne(() => InventoryLocationEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'locationId', referencedColumnName: 'id' },
  ])
  location?: InventoryLocationEntity;
}
