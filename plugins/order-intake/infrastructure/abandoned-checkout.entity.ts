import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { AbandonedItem, AbandonedStatus } from '../domain/abandoned-checkout';
import { STORE_REQUIRED_CHECK } from './store-required';

/**
 * The `abandoned_checkout` row (D3422): one per business, store, device and buyer phone, upserted by the storefront
 * and marked `converted` in the intake transaction. Items only, never client totals. Columns follow the read model's
 * quoted camelCase (D3432). The list keyset index runs ascending; Postgres scans it backwards, as `cod_order`'s.
 */
@Entity('abandoned_checkout')
@Check('CHK_abandoned_checkout_store', STORE_REQUIRED_CHECK)
@Index(['businessId', 'storeId', 'deviceId', 'phoneE164'], { unique: true })
@Index(['businessId', 'storeId', 'status', 'createdAt', 'id'])
@Index(['businessId', 'updatedAt'])
export class AbandonedCheckoutEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'uuid' })
  deviceId!: string;

  @Column({ type: 'text' })
  phoneE164!: string;

  @Column({ type: 'text' })
  customerName!: string;

  @Column({ type: 'text' })
  wilayaCode!: string;

  @Column({ type: 'integer' })
  communeOns!: number;

  @Column({ type: 'text', nullable: true })
  address!: string | null;

  @Column({ type: 'boolean' })
  stopdesk!: boolean;

  @Column({ type: 'jsonb' })
  items!: AbandonedItem[];

  /** The Meta browser cookie as sent, for the P4 ad-conversion report. */
  @Column({ type: 'text', nullable: true })
  fbp!: string | null;

  @Column({ type: 'text' })
  status!: AbandonedStatus;

  /** The `cod_order` row whose intake converted it. */
  @Column({ type: 'bigint', nullable: true })
  convertedOrderId!: string | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
