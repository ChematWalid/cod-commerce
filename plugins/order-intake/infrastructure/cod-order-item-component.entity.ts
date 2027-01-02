import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CORE_ID_COLUMN } from './core-id.column';
import { STORE_REQUIRED_CHECK } from './store-required';

@Entity('cod_order_item_component')
@Check('CHK_cod_order_item_component_store', STORE_REQUIRED_CHECK)
@Check('CHK_cod_order_item_component_quantity', '"quantity" > 0')
@Check('CHK_cod_order_item_component_list_price', '"listPrice" >= 0')
@Check('CHK_cod_order_item_component_share', '"shareTotal" >= 0')
@Check('CHK_cod_order_item_component_accepted', '"acceptedQuantity" BETWEEN 0 AND "quantity"')
@Index('cod_order_item_component_once', ['businessId', 'itemId', 'variantId'], { unique: true })
@Index('cod_order_item_component_variant', ['businessId', 'variantId', 'itemId'])
@Index('cod_order_item_component_product', ['businessId', 'productId', 'itemId'])
export class CodOrderItemComponentEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  itemId!: string;

  @Column(CORE_ID_COLUMN)
  productId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ type: 'integer', nullable: true })
  acceptedQuantity!: number | null;

  @Column({ type: 'integer' })
  listPrice!: number;

  @Column({ type: 'integer' })
  shareTotal!: number;

  @Column({ type: 'text', nullable: true })
  variantName!: string | null;

  @ManyToOne(() => CodOrderItemEntity, { onDelete: 'CASCADE', nullable: false, deferrable: 'INITIALLY DEFERRED' })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'itemId', referencedColumnName: 'id' },
  ])
  item?: CodOrderItemEntity;
}
