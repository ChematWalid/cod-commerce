import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('finance_settings')
@Check('CHK_finance_settings_business_wide', '"storeId" IS NULL')
@Check('CHK_finance_settings_return_fee', '"returnFee" >= 0')
@Index('finance_settings_once', ['businessId'], { unique: true })
export class FinanceSettingsEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'integer' })
  returnFee!: number;

  @Column({ type: 'boolean', default: false })
  hasNoFixedCosts!: boolean;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
