import { TenantEntity } from '@cod/plugin-tenancy';
import { MANUAL_DISCOUNT_NOTE_MAX } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { STORE_REQUIRED_CHECK } from './tenant-checks';

/**
 * The `order_manual_discount` row: an amount an agent took off one order, applied after the engine's own discounts
 * (D4303). It references its order with the whole scope `(businessId, storeId, codOrderId)`, like `cod_order_item`,
 * and goes with it on delete. The order is named by table, so order-ops imports none of intake's internals (D4100).
 */
@Entity('order_manual_discount')
@Check('CHK_order_manual_discount_store', STORE_REQUIRED_CHECK)
@Check('CHK_order_manual_discount_amount', '"amount" > 0')
@Index(['businessId', 'storeId', 'codOrderId'])
export class OrderManualDiscountEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  /** Whole DZD. */
  @Column({ type: 'integer' })
  amount!: number;

  @Column({ type: 'varchar', length: MANUAL_DISCOUNT_NOTE_MAX })
  note!: string;

  /** The administrator who added it. */
  @Column({ type: 'integer' })
  actorId!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @ManyToOne('cod_order', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'id' },
  ])
  order?: unknown;
}
