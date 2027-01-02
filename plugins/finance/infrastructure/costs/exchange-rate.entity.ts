import { TenantEntity } from '@cod/plugin-tenancy';
import type { WalletCurrency } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('exchange_rate')
@Check('CHK_exchange_rate_business_wide', '"storeId" IS NULL')
@Check('CHK_exchange_rate_currency', `"currency" <> 'DZD'`)
@Check('CHK_exchange_rate_rate', '"dzdPer100" > 0')
@Index('exchange_rate_of', ['businessId', 'currency', 'validFrom', 'id'])
@Index('exchange_rate_day', ['businessId', 'validFrom', 'id'])
export class ExchangeRateEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  currency!: WalletCurrency;

  @Column({ type: 'date' })
  validFrom!: string;

  @Column({ type: 'integer' })
  dzdPer100!: number;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
