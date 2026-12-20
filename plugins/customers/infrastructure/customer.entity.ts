import { TenantEntity } from '@cod/plugin-tenancy';
import type { SpamBlockReason } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

/** The CHECK of a business-wide row (D4700): a customer belongs to no store, like the ban it mirrors. */
export const BUSINESS_WIDE_CHECK = '"storeId" IS NULL';

/**
 * The `cod_customer` row (D4700; Vendure owns `customer`): one buyer phone of a business, a projection of its `cod_order` rows recounted on every
 * order event, plus the merchant's note and the ban standing read from spam (D4706). A phone banned before any order
 * gets a row without a contact or orders.
 */
@Entity('cod_customer')
@Check('CHK_cod_customer_business_wide', BUSINESS_WIDE_CHECK)
@Index('IDX_cod_customer_business_phone', ['businessId', 'phoneE164'], { unique: true })
export class CustomerEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  phoneE164!: string;

  /** The latest order's buyer name; null on a row only a ban made. */
  @Column({ type: 'text', nullable: true })
  name!: string | null;

  @Column({ type: 'text', nullable: true })
  wilayaCode!: string | null;

  @Column({ type: 'integer', nullable: true })
  communeOns!: number | null;

  @Column({ type: 'integer', default: 0 })
  ordersCount!: number;

  @Column({ type: 'integer', default: 0 })
  inProgressCount!: number;

  @Column({ type: 'integer', default: 0 })
  deliveredCount!: number;

  @Column({ type: 'integer', default: 0 })
  returnedCount!: number;

  @Column({ type: 'integer', default: 0 })
  canceledCount!: number;

  /** The delivered orders' totals, whole DZD. */
  @Column({ type: 'integer', default: 0 })
  spent!: number;

  @Column({ type: 'timestamptz', nullable: true })
  firstOrderAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastOrderAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastReturnedAt!: Date | null;

  /** The stores the buyer ordered in: what a store-limited viewer's reach is checked against (D4710). */
  @Column({ type: 'bigint', array: true, default: () => "'{}'" })
  storeIds!: string[];

  @Column({ type: 'text', default: '' })
  internalNote!: string;

  @Column({ type: 'boolean', default: false })
  isBanned!: boolean;

  @Column({ type: 'text', nullable: true })
  banReason!: SpamBlockReason | null;

  @Column({ type: 'timestamptz', nullable: true })
  bannedAt!: Date | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
