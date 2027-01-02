import { TenantEntity } from '@cod/plugin-tenancy';
import { Product } from '@vendure/core';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from '../core-id.column';
import { PackagingEntity } from './packaging.entity';

@Entity('packaging_product')
@Check('CHK_packaging_product_store', '"storeId" IS NOT NULL')
@Index('packaging_product_scope', ['businessId', 'storeId', 'packagingId', 'productId'], { unique: true })
@Index('packaging_product_product', ['businessId', 'storeId', 'productId'])
export class PackagingProductEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  packagingId!: string;

  @Column(CORE_ID_COLUMN)
  productId!: string;

  @ManyToOne(() => PackagingEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'packagingId', referencedColumnName: 'id' },
  ])
  packaging?: PackagingEntity;

  @ManyToOne(() => Product, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'productId' })
  product?: Product;
}
