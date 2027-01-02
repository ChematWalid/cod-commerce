import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ExpenseEntity } from './expense.entity';

@Entity('expense_amount')
@Check('CHK_expense_amount_business_wide', '"storeId" IS NULL')
@Check('CHK_expense_amount_amount', '"amount" > 0')
@Index('expense_amount_of', ['businessId', 'expenseId', 'validFrom', 'id'])
export class ExpenseAmountEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  expenseId!: string;

  @Column({ type: 'date' })
  validFrom!: string;

  @Column({ type: 'bigint' })
  amount!: string;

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
