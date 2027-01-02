import { CORE_ID_COLUMN, TenantEntity } from '@cod/plugin-tenancy';
import type { ExpenseCategory, Schedule } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('expense')
@Check('CHK_expense_category', `"category" NOT IN ('salaries', 'commissions')`)
@Check('CHK_expense_product', '"productId" IS NULL OR "storeId" IS NOT NULL')
@Check('CHK_expense_per_order', `"schedule" <> 'per-order' OR ("walletId" IS NULL AND "nextDueOn" IS NULL)`)
@Check('CHK_expense_ends', '"endsOn" >= "startsOn" - 1')
@Index('expense_scope', ['businessId', 'id'], { unique: true })
@Index('expense_list', ['businessId', 'startsOn', 'id'])
@Index('expense_due', ['nextDueOn'], { where: '"nextDueOn" IS NOT NULL' })
export class ExpenseEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  productId!: string | null;

  @Column({ type: 'text' })
  schedule!: Schedule;

  @Column({ type: 'text' })
  category!: ExpenseCategory;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'bigint', nullable: true })
  walletId!: string | null;

  @Column({ type: 'date' })
  startsOn!: string;

  @Column({ type: 'date', nullable: true })
  nextDueOn!: string | null;

  @Column({ type: 'date', nullable: true })
  endsOn!: string | null;

  @Column({ type: 'integer', nullable: true })
  createdById!: number | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
