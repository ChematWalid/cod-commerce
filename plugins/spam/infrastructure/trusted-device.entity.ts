import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './business-wide';

/** The `spam_trusted_device` row (D4506): a team device the business never holds, in every store (`storeId` null). */
@Entity('spam_trusted_device')
@Check('CHK_spam_trusted_device_business_wide', BUSINESS_WIDE_CHECK)
@Index(['businessId', 'deviceKey'], { unique: true })
export class TrustedDeviceEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'uuid' })
  deviceKey!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
