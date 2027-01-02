import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ExpenseEntity } from './expense.entity';

const IS_CHARGE = '"aboutEntryId" IS NULL';

@Entity('expense_entry')
@Check('CHK_expense_entry_business_wide', '"storeId" IS NULL')
@Check('CHK_expense_entry_amount', `"amount" <> 0 AND ("amount" > 0 OR "aboutEntryId" IS NOT NULL)`)
@Check('CHK_expense_entry_source', '("expenseId" IS NULL) <> ("salaryPaymentId" IS NULL)')
@Check(
  'CHK_expense_entry_person',
  '("salaryPaymentId" IS NULL) = ("memberId" IS NULL) AND ("salaryPaymentId" IS NULL) = ("administratorId" IS NULL)',
)
@Check('CHK_expense_entry_correction', '"aboutEntryId" IS NULL OR "note" IS NOT NULL')
@Index('expense_entry_scope', ['businessId', 'id', 'dueOn'], { unique: true })
@Index('expense_entry_due_once', ['businessId', 'expenseId', 'dueOn'], { unique: true, where: IS_CHARGE })
@Index('expense_entry_salary_once', ['businessId', 'salaryPaymentId'], { unique: true, where: IS_CHARGE })
@Index('expense_entry_about', ['businessId', 'aboutEntryId'], { where: '"aboutEntryId" IS NOT NULL' })
@Index('expense_entry_day', ['businessId', 'dueOn', 'id'])
export class ExpenseEntryEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint', nullable: true })
  expenseId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  salaryPaymentId!: string | null;

  @Column({ type: 'integer', nullable: true })
  administratorId!: number | null;

  @Column({ type: 'bigint', nullable: true })
  memberId!: string | null;

  @Column({ type: 'date' })
  dueOn!: string;

  @Column({ type: 'bigint' })
  amount!: string;

  @Column({ type: 'bigint', nullable: true })
  aboutEntryId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  walletId!: string | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => ExpenseEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'expenseId', referencedColumnName: 'id' },
  ])
  expense?: unknown;

  @ManyToOne(() => ExpenseEntryEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'aboutEntryId', referencedColumnName: 'id' },
    { name: 'dueOn', referencedColumnName: 'dueOn' },
  ])
  about?: unknown;
}
