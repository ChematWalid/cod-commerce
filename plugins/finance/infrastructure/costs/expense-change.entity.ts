import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { PastChangeKind } from '../../domain/costs/expense';
import { ExpenseEntity } from './expense.entity';

@Entity('expense_change')
@Check('CHK_expense_change_business_wide', '"storeId" IS NULL')
@Check('CHK_expense_change_kind', `"kind" IN ('ended-in-past', 'category')`)
@Index('expense_change_of', ['businessId', 'expenseId'])
export class ExpenseChangeEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  expenseId!: string;

  @Column({ type: 'text' })
  kind!: PastChangeKind;

  @Column({ type: 'date' })
  fromDay!: string;

  @Column({ type: 'integer', nullable: true })
  createdById!: number | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => ExpenseEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'expenseId', referencedColumnName: 'id' },
  ])
  expense?: unknown;
}
