import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('carrier_collection')
@Check('CHK_carrier_collection_business_wide', '"storeId" IS NULL')
@Check('CHK_carrier_collection_expected', '"expectedAmount" = "coveredAmount" - "charges"')
@Check('CHK_carrier_collection_difference', '"difference" = "receivedAmount" - "expectedAmount"')
@Check('CHK_carrier_collection_charges', '"isOpeningBalance" OR "charges" <= "coveredAmount"')
@Check('CHK_carrier_collection_received', '"isOpeningBalance" OR "receivedAmount" >= 0')
@Check('CHK_carrier_collection_covered', '"coveredAmount" >= 0 AND "orderCount" >= 0')
@Check('CHK_carrier_collection_opening', 'NOT "isOpeningBalance" OR ("walletId" IS NULL AND "difference" = 0)')
@Check('CHK_carrier_collection_undone', '("undoneAt" IS NULL) = ("undoNote" IS NULL)')
@Index('carrier_collection_scope', ['businessId', 'id'], { unique: true })
@Index('carrier_collection_day', ['businessId', 'occurredAt'])
@Index('carrier_collection_opening_once', ['businessId', 'carrierAccountId'], {
  unique: true,
  where: '"isOpeningBalance" AND "undoneAt" IS NULL',
})
export class CarrierCollectionEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  carrierAccountId!: string;

  @Column({ type: 'bigint', nullable: true })
  walletId!: string | null;

  @Column({ type: 'bigint' })
  coveredAmount!: string;

  @Column({ type: 'bigint' })
  charges!: string;

  @Column({ type: 'bigint' })
  expectedAmount!: string;

  @Column({ type: 'bigint' })
  receivedAmount!: string;

  @Column({ type: 'bigint' })
  difference!: string;

  @Column({ type: 'integer' })
  orderCount!: number;

  @Column({ type: 'timestamptz', nullable: true })
  startDate!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  endDate!: Date | null;

  @Column({ type: 'boolean' })
  isOpeningBalance!: boolean;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  undoneAt!: Date | null;

  @Column({ type: 'integer', nullable: true })
  undoneById!: number | null;

  @Column({ type: 'text', nullable: true })
  undoNote!: string | null;
}
