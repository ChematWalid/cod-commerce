import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from './core-id.column';

@Entity('catalog_pack_option')
@Check('CHK_catalog_pack_option_store', '"storeId" IS NOT NULL')
@Check('CHK_catalog_pack_option_quantity', '"quantity" > 0')
@Index('catalog_pack_option_pack', ['businessId', 'packProductId'])
@Index('catalog_pack_option_product', ['businessId', 'productId'])
export class PackOptionEntity extends TenantEntity {
  @PrimaryColumn({ ...CORE_ID_COLUMN, nullable: false })
  packVariantId!: string;

  @PrimaryColumn({ type: 'integer' })
  position!: number;

  @Column(CORE_ID_COLUMN)
  packProductId!: string;

  @Column(CORE_ID_COLUMN)
  productId!: string;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  variantId!: string | null;

  @Column({ type: 'integer' })
  quantity!: number;
}
