import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { standingAmountOf } from '../../domain/costs/correction';
import { ExpenseEntryNotFoundError, ExpenseNotFoundError } from '../../domain/costs/cost-errors';
import type { PageWindow } from '../../domain/page';
import type { BookedAmounts, NewCorrection, StandingAmount } from '../../domain/ports/booked-amounts.port';
import type { BookedFilter, ExpenseCharge, ExpenseEntries, ListedExpenseEntry } from '../../domain/ports/expenses.port';
import { correctionOfRow } from './correction-rows';
import { correctionsAbout } from './entry-corrections';
import { ExpenseEntryEntity } from './expense-entry.entity';
import { ExpenseEntity } from './expense.entity';
import { dayPositionOf, latestDayFirst, withinDays } from './latest-day-first';

const DAY = 'entry.dueOn';

interface ChargeRow extends ExpenseEntryEntity {
  expenseId: string;
}

const isChargeRow = (row: ExpenseEntryEntity): row is ChargeRow => row.expenseId !== null;

@Injectable()
export class ExpenseEntryRepository implements ExpenseEntries, BookedAmounts {
  readonly kind = 'expense';
  readonly ledgerType = 'expense-correction';
  readonly change = 'expense-corrected';
  private readonly entries: TenantRepository<ExpenseEntryEntity>;
  private readonly expenses: TenantRepository<ExpenseEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.entries = repositories.for(ExpenseEntryEntity);
    this.expenses = repositories.for(ExpenseEntity);
  }

  async book(tx: TenantScope, { amount, ...charge }: ExpenseCharge): Promise<string> {
    const id = this.ids.next();
    await this.entries.insert(tx, { ...charge, id, amount: String(amount), createdAt: new Date() });
    return id;
  }

  async lastBookedOn(tx: TenantScope, expenseId: string): Promise<string | null> {
    const [last] = await this.entries.find(tx, {
      ...{ where: { expenseId, aboutEntryId: IsNull() }, order: { dueOn: 'DESC' }, take: 1 },
    });
    return last?.dueOn ?? null;
  }

  async salariesBooked(scope: TenantScope, first: string, last: string): Promise<ReadonlyMap<string, number>> {
    const booked = await tenantQuery(scope, this.entries, 'entry')
      .select('entry.memberId', 'memberId')
      .addSelect('SUM(entry.amount)', 'amount')
      .andWhere('entry.salaryPaymentId IS NOT NULL AND entry.dueOn BETWEEN :first AND :last', { first, last })
      .groupBy('entry.memberId')
      .getRawMany<{ readonly memberId: string; readonly amount: string }>();
    return new Map(booked.map(({ memberId, amount }) => [memberId, Number(amount)]));
  }

  async lockStanding(tx: TenantScope, id: string): Promise<StandingAmount> {
    const { expenseId, amount, walletId } = await this.chargeOf(tx, id);
    const expense = await tenantQuery(tx, this.expenses, 'expense')
      .andWhere('expense.id = :expenseId', { expenseId })
      .setLock('pessimistic_write')
      .getOne();
    if (expense === null) throw new ExpenseNotFoundError();
    const corrections = (await this.entries.find(tx, { where: { aboutEntryId: id } })).map(correctionOfRow);
    const standing = standingAmountOf(Number(amount), corrections);
    return { id, standing, walletId, currency: PLATFORM_CURRENCY_CODE, storeId: expense.storeId };
  }

  async appendCorrection(tx: TenantScope, aboutEntryId: string, { amount, ...by }: NewCorrection): Promise<string> {
    const { expenseId, dueOn, walletId } = await this.chargeOf(tx, aboutEntryId);
    const id = this.ids.next();
    await this.entries.insert(tx, {
      ...{ ...by, id, expenseId, dueOn, walletId, aboutEntryId, amount: String(amount), createdAt: new Date() },
    });
    return id;
  }

  async latestFirst(
    scope: TenantScope,
    { expenseId: onlyOf, ...days }: BookedFilter,
    window: PageWindow,
  ): Promise<readonly ListedExpenseEntry[]> {
    const listed = tenantQuery(scope, this.entries, 'entry').andWhere(
      'entry.aboutEntryId IS NULL AND entry.expenseId IS NOT NULL',
    );
    if (onlyOf !== undefined) listed.andWhere('entry.expenseId = :onlyOf', { onlyOf });
    const page = latestDayFirst(withinDays(listed, DAY, days), DAY, window);
    const charges = (await page.getMany()).filter(isChargeRow);
    const correctionsOf = await correctionsAbout(this.entries, scope, charges);
    const expenses = await this.expenses.find(scope, { where: { id: In(charges.map(({ expenseId }) => expenseId)) } });
    return charges.map(({ id, expenseId, dueOn, amount, walletId }) => {
      const expense = expenses.find((one) => one.id === expenseId);
      if (expense === undefined) throw new ExpenseNotFoundError();
      const { name, category, storeId, productId, createdById } = expense;
      return {
        ...{ id, expenseId, dueOn, amount: Number(amount), walletId, ...dayPositionOf(dueOn) },
        ...{ name, category, storeId, productId, corrections: correctionsOf(id) },
        actorId: createdById === null ? null : String(createdById),
      };
    });
  }

  private async chargeOf(scope: TenantScope, id: string): Promise<ChargeRow> {
    const charge = await this.entries.findOne(scope, { id, aboutEntryId: IsNull(), expenseId: Not(IsNull()) });
    if (charge === null || !isChargeRow(charge)) throw new ExpenseEntryNotFoundError();
    return charge;
  }
}
