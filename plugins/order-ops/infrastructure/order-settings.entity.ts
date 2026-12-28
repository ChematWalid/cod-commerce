import { TenantEntity } from '@cod/plugin-tenancy';
import { CARRIER_SILENCE_DAYS } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './tenant-checks';

/** The `order_settings` row: one per business (a unique index, as `TenantEntity` keeps `businessId` a plain column). */
@Entity('order_settings')
@Check('CHK_order_settings_business', BUSINESS_WIDE_CHECK)
@Check(
  'CHK_order_settings_silence',
  `"carrierSilenceDays" BETWEEN ${String(CARRIER_SILENCE_DAYS.min)} AND ${String(CARRIER_SILENCE_DAYS.max)}`,
)
// Named: TypeORM would give it the name of TenantEntity's plain `businessId` index, which has the same columns.
@Index('UQ_order_settings_business', ['businessId'], { unique: true })
export class OrderSettingsEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'boolean', default: false })
  requireCancelReason!: boolean;

  @Column({ type: 'boolean', default: false })
  useLabelStatuses!: boolean;

  @Column({ type: 'integer', nullable: true })
  carrierSilenceDays!: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  suggestedSeededAt!: Date | null;
}
