import { TenantEntity } from '@cod/plugin-tenancy';
import type { DueEntryKind, DueMethod } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { FinanceDueEntity } from './finance-due.entity';

const ABOVE_ZERO = 'COALESCE("amount", 0) > 0';

@Entity('finance_due_entry')
@Check('CHK_finance_due_entry_store', '"storeId" IS NOT NULL')
@Check(
  'CHK_finance_due_entry_kind',
  `"kind" IN ('proposal', 'amount', 'payment', 'correction', 'reversed', 'given-back', 'kept')`,
)
@Check(
  'CHK_finance_due_entry_amount',
  `("kind" <> 'proposal' OR "amount" IS NOT NULL) AND ("kind" NOT IN ('proposal', 'amount') OR COALESCE("amount", 0) >= 0)`,
)
@Check(
  'CHK_finance_due_entry_payment',
  `"kind" <> 'payment' OR (${ABOVE_ZERO} AND "walletId" IS NOT NULL AND "method" IS NOT NULL)`,
)
@Check('CHK_finance_due_entry_given_back', `"kind" <> 'given-back' OR ${ABOVE_ZERO}`)
@Check('CHK_finance_due_entry_kept', `"kind" <> 'kept' OR (${ABOVE_ZERO} AND "note" IS NOT NULL)`)
@Check('CHK_finance_due_entry_correction', `"kind" <> 'correction' OR (${ABOVE_ZERO} AND "note" IS NOT NULL)`)
@Check('CHK_finance_due_entry_corrects', `("kind" = 'correction') = ("correctsId" IS NOT NULL)`)
@Check('CHK_finance_due_entry_reversed', `"kind" <> 'reversed' OR "amount" IS NULL`)
@Index('finance_due_entry_scope', ['businessId', 'id'], { unique: true })
@Index('finance_due_entry_of', ['businessId', 'dueId', 'id'], { unique: true })
@Index('finance_due_entry_sequence', ['businessId', 'dueId', 'sequence'], { unique: true })
@Index('finance_due_entry_day', ['businessId', 'occurredAt'])
@Index('finance_due_entry_reversed_once', ['businessId', 'dueId'], { unique: true, where: `"kind" = 'reversed'` })
export class FinanceDueEntryEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  dueId!: string;

  @Column({ type: 'integer' })
  sequence!: number;

  @Column({ type: 'text' })
  kind!: DueEntryKind;

  @Column({ type: 'bigint', nullable: true })
  amount!: string | null;

  @Column({ type: 'bigint', nullable: true })
  walletId!: string | null;

  @Column({ type: 'text', nullable: true })
  method!: DueMethod | null;

  @Column({ type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ type: 'bigint', nullable: true })
  correctsId!: string | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => FinanceDueEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'dueId', referencedColumnName: 'id' },
  ])
  due?: unknown;

  @ManyToOne(() => FinanceDueEntryEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'dueId', referencedColumnName: 'dueId' },
    { name: 'correctsId', referencedColumnName: 'id' },
  ])
  corrects?: unknown;
}
