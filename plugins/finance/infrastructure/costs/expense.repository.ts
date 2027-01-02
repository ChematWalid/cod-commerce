import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { DATED_SCHEDULES, RECURRING_SCHEDULES, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull, LessThanOrEqual, Not } from 'typeorm';
import { ExpenseAmountMissingError, ExpenseNotFoundError } from '../../domain/costs/cost-errors';
import type { DatedAmount, Expense, NewExpense } from '../../domain/costs/expense';
import type { PageWindow } from '../../domain/page';
import type { ExpenseNames } from '../../domain/ports/expense-names.port';
import type {
  ByWhom,
  DueAmount,
  ExpenseDue,
  ExpensePatch,
  Expenses,
  ListedExpense,
  ListedExpenses,
  PastChange,
} from '../../domain/ports/expenses.port';
import { ExpenseAmountEntity } from './expense-amount.entity';
import { ExpenseChangeEntity } from './expense-change.entity';
import { ExpenseEntity } from './expense.entity';
import { dayPositionOf, latestDayFirst } from './latest-day-first';
import { valueOnDaySql } from './value-on-day.sql';

const DUES_SQL = `(SELECT UNNEST(CAST(:expenseIds AS bigint[])) AS "expenseId", UNNEST(CAST(:days AS date[])) AS "dueOn")`;

const DAY_SHOWN_SQL = `COALESCE(expense."nextDueOn",
  GREATEST(expense."startsOn", LEAST(expense."endsOn", CAST(:today AS date))))`;

const amountSql = (daySql: string): string =>
  valueOnDaySql({ table: 'expense_amount', businessIdSql: 'expense."businessId"', ownerSql: 'expense."id"', daySql });

const expenseOf = (row: ExpenseEntity): Expense => ({
  ...{ id: row.id, storeId: row.storeId, productId: row.productId, schedule: row.schedule, category: row.category },
  ...{ name: row.name, walletId: row.walletId, startsOn: row.startsOn, nextDueOn: row.nextDueOn, endsOn: row.endsOn },
});

@Injectable()
export class ExpenseRepository implements Expenses, ExpenseNames {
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

  async dueBy(scope: TenantScope, day: string): Promise<readonly Expense[]> {
    const rows = await this.expenses.find(scope, { where: { nextDueOn: LessThanOrEqual(day) } });
    return rows.map(expenseOf);
  }

  async amountsOn(scope: TenantScope, dues: readonly ExpenseDue[]): Promise<readonly DueAmount[]> {
    const rows = await tenantQuery(scope, this.expenses, 'expense')
      .innerJoin(DUES_SQL, 'due', 'due."expenseId" = expense.id')
      .select('expense.id', 'expenseId')
      .addSelect('CAST(due."dueOn" AS text)', 'dueOn')
      .addSelect(amountSql('due."dueOn"'), 'amount')
      .setParameters({ expenseIds: dues.map(({ expenseId }) => expenseId), days: dues.map(({ dueOn }) => dueOn) })
      .orderBy('"dueOn"', 'ASC')
      .addOrderBy('"expenseId"', 'ASC')
      .getRawMany<ExpenseDue & { readonly amount: string | null }>();
    return rows.map(({ amount, ...due }) => {
      if (amount === null) throw new ExpenseAmountMissingError();
      return { ...due, amount: Number(amount) };
    });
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

  async namesOf(scope: TenantScope, ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const rows = await this.expenses.find(scope, { select: { id: true, name: true }, where: { id: In([...ids]) } });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  hasRecurring(scope: TenantScope): Promise<boolean> {
    return tenantQuery(scope, this.expenses, 'expense')
      .andWhere('expense.schedule IN (:...schedules)', { schedules: RECURRING_SCHEDULES })
      .andWhere('COALESCE(expense.endsOn >= expense.startsOn, TRUE)')
      .getExists();
  }

  async latestFirst(
    scope: TenantScope,
    { today, isWithoutWallet, dueBy }: ListedExpenses,
    window: PageWindow,
  ): Promise<readonly ListedExpense[]> {
    const listed = tenantQuery(scope, this.expenses, 'expense')
      .addSelect(amountSql(DAY_SHOWN_SQL), 'amountShown')
      .setParameter('today', today);
    if (dueBy !== undefined) listed.andWhere('expense.nextDueOn <= :dueBy', { dueBy });
    if (isWithoutWallet) {
      listed.andWhere('expense.walletId IS NULL AND expense.schedule IN (:...dated)', { dated: DATED_SCHEDULES });
    }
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
