import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './checks';

/**
 * The `carrier_product` row (P5.S6): the product a carrier account holds for one of our variants. It is a table and not
 * a field of the variant because a business may connect several accounts, and each has its own ids.
 */
@Entity('carrier_product')
@Check('CHK_carrier_product_business', BUSINESS_WIDE_CHECK)
@Index('carrier_product_variant', ['businessId', 'carrierAccountId', 'variantId'], { unique: true })
export class CarrierProductEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  carrierAccountId!: string;

  @Column({ type: 'bigint' })
  variantId!: string;

  @Column({ type: 'text' })
  carrierProductId!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
