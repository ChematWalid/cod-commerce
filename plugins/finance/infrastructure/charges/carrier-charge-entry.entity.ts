import { TenantEntity } from '@cod/plugin-tenancy';
import type { CarrierChargeKind } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CarrierCollectionOrderEntity } from '../collections/carrier-collection-order.entity';
import { CarrierCollectionEntity } from '../collections/carrier-collection.entity';
import { FinanceDueEntryEntity } from '../dues/finance-due-entry.entity';

@Entity('carrier_charge_entry')
@Check('CHK_carrier_charge_entry_amount', '"amount" <> 0')
@Check(
  'CHK_carrier_charge_entry_about',
  `"kind" NOT IN ('undo', 'fee-reversed', 'fee-correction', 'payout-owed-back-correction', 'compensation-correction') OR "aboutEntryId" IS NOT NULL`,
)
@Check('CHK_carrier_charge_entry_coverage', `"kind" <> 'payout-owed-back' OR "coverageId" IS NOT NULL`)
@Check(
  'CHK_carrier_charge_entry_due_entry',
  `"kind" NOT IN ('compensation-returned', 'compensation-correction') OR "dueEntryId" IS NOT NULL`,
)
@Index('carrier_charge_entry_day', ['businessId', 'occurredAt'])
@Index('carrier_charge_entry_about', ['businessId', 'aboutEntryId'])
@Index('carrier_charge_entry_undo_once', ['businessId', 'aboutEntryId'], { unique: true, where: `"kind" = 'undo'` })
@Index('carrier_charge_entry_reversal_once', ['businessId', 'aboutEntryId'], {
  unique: true,
  where: `"kind" = 'fee-reversed'`,
})
@Index('carrier_charge_entry_owed_back_once', ['businessId', 'coverageId'], {
  unique: true,
  where: `"kind" = 'payout-owed-back'`,
})
@Index('carrier_charge_entry_due_entry_once', ['businessId', 'dueEntryId'], {
  unique: true,
  where: '"dueEntryId" IS NOT NULL',
})
@Index('carrier_charge_entry_collection', ['businessId', 'collectionId'], { where: '"collectionId" IS NOT NULL' })
@Index('carrier_charge_entry_open', { synchronize: false })
export class CarrierChargeEntryEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  carrierAccountId!: string;

  @Column({ type: 'text' })
  kind!: CarrierChargeKind;

  @Column({ type: 'bigint' })
  amount!: string;

  @Column({ type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ type: 'bigint', nullable: true })
  codOrderId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  parcelId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  collectionId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  coverageId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  dueEntryId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  aboutEntryId!: string | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => CarrierCollectionEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'collectionId', referencedColumnName: 'id' },
  ])
  collection?: unknown;

  @ManyToOne(() => CarrierCollectionOrderEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'coverageId', referencedColumnName: 'id' },
  ])
  coverage?: unknown;

  @ManyToOne(() => FinanceDueEntryEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'dueEntryId', referencedColumnName: 'id' },
  ])
  dueEntry?: unknown;
}
