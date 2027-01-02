import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { monthOf, PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import { standingAmountOf } from '../../domain/costs/correction';
import { ExpenseEntryNotFoundError } from '../../domain/costs/cost-errors';
import type { PageWindow } from '../../domain/page';
import type { BookedAmounts, NewCorrection, StandingAmount } from '../../domain/ports/booked-amounts.port';
import type { BookedDays } from '../../domain/ports/expenses.port';
import type { ListedSalary, Salaries, SalariesOfMonth, SalaryCharge } from '../../domain/ports/salaries.port';
import { correctionOfRow } from './correction-rows';
import { correctionsAbout } from './entry-corrections';
import { ExpenseEntryEntity } from './expense-entry.entity';
import { dayPositionOf, latestDayFirst, withinDays } from './latest-day-first';

const DAY = 'entry.dueOn';
const MONTH_SQL = `to_char(${DAY}, 'YYYY-MM')`;
const ID_BELOW_EVERY_ENTRY = '1';

interface SalaryRow extends ExpenseEntryEntity {
  salaryPaymentId: string;
  memberId: string;
  administratorId: number;
}

const isSalaryRow = (row: ExpenseEntryEntity): row is SalaryRow =>
  row.salaryPaymentId !== null && row.memberId !== null && row.administratorId !== null;

@Injectable()
export class SalaryEntryRepository implements Salaries, BookedAmounts {
  readonly kind = 'salary';
  readonly ledgerType = 'salary-correction';
  readonly change = 'salary-corrected';
  private readonly entries: TenantRepository<ExpenseEntryEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.entries = repositories.for(ExpenseEntryEntity);
  }

  async book(tx: TenantScope, { paymentId, paidOn, amount, ...charge }: SalaryCharge): Promise<string> {
    const id = this.ids.next();
    await this.entries.insert(tx, {
      ...{ ...charge, id, salaryPaymentId: paymentId, dueOn: paidOn, amount: String(amount), createdAt: new Date() },
    });
    return id;
  }

  async latestFirst(scope: TenantScope, days: BookedDays, window: PageWindow): Promise<readonly ListedSalary[]> {
    const page = latestDayFirst(withinDays(this.payments(scope), DAY, days), DAY, window);
    const payments = (await page.getMany()).filter(isSalaryRow);
    const correctionsOf = await correctionsAbout(this.entries, scope, payments);
    return payments.map(({ id, memberId, dueOn, amount }) => ({
      ...{ id, memberId, paidOn: dueOn, amount: Number(amount), ...dayPositionOf(dueOn) },
      corrections: correctionsOf(id),
    }));
  }

  async byMonth(scope: TenantScope, days: BookedDays): Promise<readonly SalariesOfMonth[]> {
    const salaries = tenantQuery(scope, this.entries, 'entry')
      .select(MONTH_SQL, 'month')
      .addSelect('SUM(entry.amount)', 'amount')
      .andWhere('entry.salaryPaymentId IS NOT NULL')
      .groupBy(MONTH_SQL);
    const months = await withinDays(salaries, DAY, days).getRawMany<{
      readonly month: string;
      readonly amount: string;
    }>();
    return months.map(({ month, amount }) => ({
      ...{ month, amount: Number(amount), id: ID_BELOW_EVERY_ENTRY, ...dayPositionOf(monthOf(month).last) },
    }));
  }

  async lockStanding(tx: TenantScope, id: string): Promise<StandingAmount> {
    const { amount, walletId, administratorId } = await this.locked(tx, id);
    const corrections = (await this.entries.find(tx, { where: { aboutEntryId: id } })).map(correctionOfRow);
    const standing = standingAmountOf(Number(amount), corrections);
    return {
      ...{ id, standing, walletId, currency: PLATFORM_CURRENCY_CODE, storeId: null },
      paidToAdministratorId: administratorId,
    };
  }

  async appendCorrection(tx: TenantScope, aboutEntryId: string, { amount, ...by }: NewCorrection): Promise<string> {
    const { salaryPaymentId, memberId, administratorId, dueOn, walletId } = await this.locked(tx, aboutEntryId);
    const id = this.ids.next();
    await this.entries.insert(tx, {
      ...{ ...by, id, aboutEntryId, salaryPaymentId, memberId, administratorId, dueOn, walletId },
      ...{ amount: String(amount), createdAt: new Date() },
    });
    return id;
  }

  private payments(scope: TenantScope): SelectQueryBuilder<ExpenseEntryEntity> {
    return tenantQuery(scope, this.entries, 'entry').andWhere(
      'entry.aboutEntryId IS NULL AND entry.salaryPaymentId IS NOT NULL',
    );
  }

  private async locked(tx: TenantScope, id: string): Promise<SalaryRow> {
    const payment = await this.payments(tx).andWhere('entry.id = :id', { id }).setLock('pessimistic_write').getOne();
    if (payment === null || !isSalaryRow(payment)) throw new ExpenseEntryNotFoundError();
    return payment;
  }
}
