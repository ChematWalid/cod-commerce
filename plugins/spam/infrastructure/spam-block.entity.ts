import { TenantEntity } from '@cod/plugin-tenancy';
import type { SpamBlockReason } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './business-wide';

/**
 * The `spam_block` row (D4504, D4506): a phone (E.164) or a device key the business refuses in every store, so
 * `storeId` stays null. A submit from it is refused with nothing written.
 */
@Entity('spam_block')
@Check('CHK_spam_block_business_wide', BUSINESS_WIDE_CHECK)
@Index(['businessId', 'kind', 'value'], { unique: true })
export class SpamBlockEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  kind!: 'phone' | 'device';

  @Column({ type: 'text' })
  value!: string;

  @Column({ type: 'text' })
  reason!: SpamBlockReason;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
