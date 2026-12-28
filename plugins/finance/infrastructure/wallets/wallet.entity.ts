import { TenantEntity } from '@cod/plugin-tenancy';
import type { WalletCurrency } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn, Unique } from 'typeorm';

@Entity('wallet')
@Check('CHK_wallet_business_wide', '"storeId" IS NULL')
@Check('CHK_wallet_default', `NOT "isDefault" OR ("currency" = 'DZD' AND "archivedAt" IS NULL)`)
@Unique('UQ_wallet_currency', ['businessId', 'id', 'currency'])
@Index('wallet_default', ['businessId'], { unique: true, where: '"isDefault"' })
export class WalletEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text', nullable: true })
  name!: string | null;

  @Column({ type: 'text' })
  currency!: WalletCurrency;

  @Column({ type: 'boolean' })
  isDefault!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt!: Date | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
