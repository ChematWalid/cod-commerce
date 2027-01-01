import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { ExpenseAmountMissingError, ExpenseNotFoundError } from '../../domain/costs/cost-errors';
import type { DatedAmount, Expense, NewExpense } from '../../domain/costs/expense';
import type { PageWindow } from '../../domain/page';
import type { ByWhom, ExpensePatch, Expenses, ListedExpense, PastChange } from '../../domain/ports/expenses.port';
import { ExpenseAmountEntity } from './expense-amount.entity';
import { ExpenseChangeEntity } from './expense-change.entity';
import { ExpenseEntity } from './expense.entity';
import { dayPositionOf, latestDayFirst } from './latest-day-first';
import { valueOnDaySql } from './value-on-day.sql';

const DAY_SHOWN_SQL = `COALESCE(expense."nextDueOn",
  GREATEST(expense."startsOn", LEAST(expense."endsOn", CAST(:today AS date))))`;

const amountSql = (daySql: string): string =>
  valueOnDaySql({ table: 'expense_amount', businessIdSql: 'expense."businessId"', ownerSql: 'expense."id"', daySql });

const expenseOf = (row: ExpenseEntity): Expense => ({
  ...{ id: row.id, storeId: row.storeId, productId: row.productId, schedule: row.schedule, category: row.category },
  ...{ name: row.name, walletId: row.walletId, startsOn: row.startsOn, nextDueOn: row.nextDueOn, endsOn: row.endsOn },
});

@Injectable()
export class ExpenseRepository implements Expenses {
  private readonly expenses: TenantRepository<ExpenseEntity>;
  private readonly amounts: TenantRepository<ExpenseAmountEntity>;
  private readonly changes: TenantRepository<ExpenseChangeEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.expenses = repositories.for(ExpenseEntity);
    this.amounts = repositories.for(ExpenseAmountEntity);
    this.changes = repositories.for(ExpenseChangeEntity);
  }

  async insert(
    tx: TenantScope,
    { actorId: createdById, ...expense }: NewExpense & { readonly nextDueOn: string | null } & ByWhom,
  ): Promise<string> {
    const id = this.ids.next();
    await this.expenses.insert(tx, { ...expense, id, createdById, createdAt: new Date() });
    return id;
  }

  async lock(tx: TenantScope, id: string): Promise<Expense | null> {
    const row = await tenantQuery(tx, this.expenses, 'expense')
      .andWhere('expense.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();
    return row === null ? null : expenseOf(row);
  }

  async change(tx: TenantScope, id: string, patch: ExpensePatch): Promise<void> {
    const changed = await this.expenses.update(tx, { id }, patch);
    if (changed === 0) throw new ExpenseNotFoundError();
  }

  async setAmount(
    tx: TenantScope,
    expenseId: string,
    { amount, validFrom, actorId: createdById }: DatedAmount & ByWhom,
  ): Promise<void> {
    const dated = { validFrom, amount: String(amount), createdById, createdAt: new Date() };
    await this.amounts.insert(tx, { ...dated, id: this.ids.next(), expenseId });
  }

  async amountOn(tx: TenantScope, expenseId: string, day: string): Promise<number | null> {
    const found = await tenantQuery(tx, this.expenses, 'expense')
      .select(amountSql('CAST(:day AS date)'), 'amount')
      .andWhere('expense.id = :expenseId', { expenseId })
      .setParameter('day', day)
      .getRawOne<{ readonly amount: string | null }>();
    return found === undefined || found.amount === null ? null : Number(found.amount);
  }

  async noteChange(
    tx: TenantScope,
    expenseId: string,
    { kind, fromDay, actorId: createdById }: PastChange,
  ): Promise<void> {
    await this.changes.insert(tx, {
      ...{ id: this.ids.next(), expenseId, kind, fromDay, createdById, createdAt: new Date() },
    });
  }

  async isInUse(tx: TenantScope, walletId: string): Promise<boolean> {
    return (await this.expenses.count(tx, { walletId, nextDueOn: Not(IsNull()) })) > 0;
  }

  async latestFirst(scope: TenantScope, today: string, window: PageWindow): Promise<readonly ListedExpense[]> {
    const listed = tenantQuery(scope, this.expenses, 'expense')
      .addSelect(amountSql(DAY_SHOWN_SQL), 'amountShown')
      .setParameter('today', today);
    const { entities, raw } = await latestDayFirst(listed, 'expense.startsOn', window).getRawAndEntities<{
      readonly amountShown: string | null;
    }>();
    const amounts = await this.amounts.find(scope, {
      where: { expenseId: In(entities.map(({ id }) => id)) },
      order: { validFrom: 'DESC', id: 'DESC' },
    });
    return entities.map((row, index) => {
      const shown = raw[index]?.amountShown ?? null;
      if (shown === null) throw new ExpenseAmountMissingError();
      const own = amounts.filter(({ expenseId }) => expenseId === row.id);
      return {
        ...{ ...expenseOf(row), ...dayPositionOf(row.startsOn), amount: Number(shown) },
        amounts: own.map(({ amount, validFrom }) => ({ amount: Number(amount), validFrom })),
      };
    });
  }
}
