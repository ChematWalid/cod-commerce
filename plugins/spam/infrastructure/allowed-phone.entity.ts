import { TenantEntity } from '@cod/plugin-tenancy';
import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/** The `spam_allowed_phone` row (D4506): a number (E.164) the business never holds, in every store (`storeId` null). */
@Entity('spam_allowed_phone')
@Index(['businessId', 'phoneE164'], { unique: true })
export class AllowedPhoneEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  phoneE164!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
