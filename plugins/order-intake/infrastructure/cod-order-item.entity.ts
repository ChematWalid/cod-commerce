import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { CodOrderItemKind } from '../domain/rows';
import { CodOrderEntity } from './cod-order.entity';
import { CORE_ID_COLUMN } from './core-id.column';
import { STORE_REQUIRED_CHECK } from './store-required';

/**
 * The `cod_order_item` row: one ordered line at the price the order was placed at. Its order is referenced with the
 * whole scope `(businessId, storeId, codOrderId)`, so a line can never hang off another store's order, and goes with
 * it on delete.
 */
@Entity('cod_order_item')
@Check('CHK_cod_order_item_store', STORE_REQUIRED_CHECK)
@Check('CHK_cod_order_item_accepted', '"acceptedQuantity" BETWEEN 0 AND "quantity"')
@Index(['businessId', 'storeId', 'codOrderId'])
@Index('cod_order_item_scope', ['businessId', 'storeId', 'id'], { unique: true })
// A product's and a variant's lines (P4.S2): the list's product and variant filters, the duplicate twin's shared line.
@Index('cod_order_item_product', ['businessId', 'productId', 'codOrderId'])
@Index('cod_order_item_variant', ['businessId', 'variantId', 'codOrderId'])
export class CodOrderItemEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  /** The variant's product when the order was placed (#353, P4.S5); null on rows recorded before it was kept. */
  @Column({ ...CORE_ID_COLUMN, nullable: true })
  productId!: string | null;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ type: 'integer', nullable: true })
  acceptedQuantity!: number | null;

  @Column({ type: 'integer' })
  unitPrice!: number;

  @Column({ type: 'integer' })
  totalPrice!: number;

  @Column({ type: 'bigint', array: true })
  offerIds!: string[];

  /*
   * The token facts P4.S3 rebuilds the order's cart from (#353, ADR 0004 `l`/`a`). All nullable: rows recorded
   * before they were kept carry none.
   */

  @Column({ type: 'text', nullable: true })
  kind!: CodOrderItemKind | null;

  @Column({ type: 'integer', nullable: true })
  originalUnitPrice!: number | null;

  @Column({ type: 'bigint', nullable: true })
  giftOfferId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  addonOfferId!: string | null;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  parentVariantId!: string | null;

  @Column({ type: 'text', nullable: true })
  variantName!: string | null;

  @ManyToOne(() => CodOrderEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'id' },
  ])
  order?: CodOrderEntity;
}
