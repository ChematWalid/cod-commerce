import { TenantEntity } from '@cod/plugin-tenancy';
import type { DueKind } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('finance_due')
@Check('CHK_finance_due_store', '"storeId" IS NOT NULL')
@Check('CHK_finance_due_kind', `"kind" IN ('buyer-refund', 'carrier-compensation')`)
@Check('CHK_finance_due_end', `("kind" = 'carrier-compensation') = ("endId" IS NOT NULL)`)
@Check('CHK_finance_due_return', `"returnId" IS NULL OR "kind" = 'buyer-refund'`)
@Check(
  'CHK_finance_due_parcel',
  `"kind" <> 'carrier-compensation' OR ("parcelId" IS NOT NULL AND "carrierAccountId" IS NOT NULL)`,
)
@Index('finance_due_scope', ['businessId', 'id'], { unique: true })
@Index('finance_due_of_return', ['businessId', 'returnId'], { unique: true, where: '"returnId" IS NOT NULL' })
@Index('finance_due_of_end', ['businessId', 'endId'], { unique: true, where: '"endId" IS NOT NULL' })
@Index('finance_due_of_exchange', ['businessId', 'codOrderId'], {
  unique: true,
  where: `"kind" = 'buyer-refund' AND "returnId" IS NULL`,
})
@Index('finance_due_of_order', ['businessId', 'codOrderId'])
@Index('finance_due_list', ['businessId', 'kind', 'dueAt', 'id'])
export class FinanceDueEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  kind!: DueKind;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'bigint', nullable: true })
  parcelId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  endId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  returnId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  carrierAccountId!: string | null;

  @Column({ type: 'timestamptz' })
  dueAt!: Date;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
