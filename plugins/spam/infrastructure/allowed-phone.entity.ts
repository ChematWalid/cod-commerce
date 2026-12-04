import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './business-wide';

/** The `spam_allowed_phone` row (D4506): a number (E.164) the business never holds, in every store (`storeId` null). */
@Entity('spam_allowed_phone')
@Check('CHK_spam_allowed_phone_business_wide', BUSINESS_WIDE_CHECK)
@Index(['businessId', 'phoneE164'], { unique: true })
export class AllowedPhoneEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  phoneE164!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
