import { TenantEntity } from '@cod/plugin-tenancy';
import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/** The `spam_trusted_device` row (D4506): a team device the business never holds, in every store (`storeId` null). */
@Entity('spam_trusted_device')
@Index(['businessId', 'deviceKey'], { unique: true })
export class TrustedDeviceEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'uuid' })
  deviceKey!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
