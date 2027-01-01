import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from './core-id.column';
import { GoodsOutEntity } from './goods-out.entity';

@Entity('goods_back')
@Check('CHK_goods_back_store', '"storeId" IS NOT NULL')
@Check('CHK_goods_back_restocked', '"restockedQty" >= 0')
@Check('CHK_goods_back_damaged', '"damagedQty" >= 0')
@Check('CHK_goods_back_missing', '"missingQty" >= 0')
@Check('CHK_goods_back_written_off', '"writtenOffQty" >= 0')
@Check('CHK_goods_back_missing_since', '("missingQty" = 0 AND "writtenOffQty" = 0) OR "missingSince" IS NOT NULL')
@Check(
  'CHK_goods_back_moved',
  '"shelfMoved" BETWEEN -("restockedQty" + "damagedQty" + "missingQty" + "writtenOffQty") AND "restockedQty" AND "damagedMoved" BETWEEN 0 AND "damagedQty"',
)
@Index('goods_back_return_variant', ['businessId', 'returnId', 'variantId'], { unique: true })
@Index('goods_back_scope', ['businessId', 'storeId', 'returnId', 'variantId'], { unique: true })
@Index('goods_back_goods_out', ['businessId', 'storeId', 'codOrderId', 'variantId'])
@Index('goods_back_missing', ['businessId', 'storeId', 'missingSince', 'id'], {
  where: '"missingQty" > 0 AND "reversedAt" IS NULL',
})
@Index('goods_back_written_off', ['businessId', 'storeId', 'missingSince', 'id'], {
  where: '"writtenOffQty" > 0 AND "reversedAt" IS NULL',
})
export class GoodsBackEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  returnId!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'integer', default: 0 })
  restockedQty!: number;

  @Column({ type: 'integer', default: 0 })
  damagedQty!: number;

  @Column({ type: 'integer', default: 0 })
  missingQty!: number;

  @Column({ type: 'timestamptz', nullable: true })
  missingSince!: Date | null;

  @Column({ type: 'integer', default: 0 })
  writtenOffQty!: number;

  @Column({ type: 'integer', default: 0 })
  shelfMoved!: number;

  @Column({ type: 'integer', default: 0 })
  damagedMoved!: number;

  @Column({ type: 'integer', default: 0 })
  shelfCounts!: number;

  @Column({ type: 'integer', default: 0 })
  damagedCounts!: number;

  @Column({ type: 'timestamptz', nullable: true })
  reversedAt!: Date | null;

  @ManyToOne('return_record', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'codOrderId' },
    { name: 'returnId', referencedColumnName: 'id' },
  ])
  returnRecord?: { readonly parcelId: string | null };

  @ManyToOne(() => GoodsOutEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'codOrderId' },
    { name: 'variantId', referencedColumnName: 'variantId' },
  ])
  goodsOut?: GoodsOutEntity;
}
