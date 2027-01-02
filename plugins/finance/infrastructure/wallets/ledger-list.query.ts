import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { BUSINESS_TIME_ZONE, type TenantScope, type WalletCurrency } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import type { PageWindow } from '../../domain/page';
import type {
  LedgerFilter,
  LedgerReads,
  LedgerRow,
  SalaryDay,
  SalaryDaysFilter,
} from '../../domain/ports/ledger-reads.port';
import { SALARY_TYPES } from '../../domain/wallets/ledger-types';
import type { WalletFlow } from '../../domain/wallets/totals';
import { newestFirst } from '../newest-first';
import { WalletTransactionEntity } from './wallet-transaction.entity';

const DIRECTION_SQL = { in: 'entry.amount > 0', out: 'entry.amount < 0' } as const;

const DAY_SQL = `to_char(entry.occurredAt AT TIME ZONE CAST(:zone AS text), 'YYYY-MM-DD')`;

const rowOf = (entry: WalletTransactionEntity): LedgerRow => ({
  id: entry.id,
  occurredAt: entry.occurredAt,
  walletId: entry.walletId,
  type: entry.type,
  amount: Number(entry.amount),
  currency: entry.currency,
  groupId: entry.groupId,
  storeId: entry.storeId,
  codOrderId: entry.codOrderId,
  carrierAccountId: entry.carrierAccountId,
  itemName: entry.itemName,
  quantity: entry.quantity,
  actorId: entry.actorId === null ? null : String(entry.actorId),
  note: entry.note,
});

@Injectable()
export class LedgerListQuery implements LedgerReads {
  private readonly entries: TenantRepository<WalletTransactionEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.entries = repositories.for(WalletTransactionEntity);
  }

  async newestFirst(scope: TenantScope, filter: LedgerFilter, window: PageWindow): Promise<readonly LedgerRow[]> {
    return (await newestFirst(this.matching(scope, filter), window).getMany()).map(rowOf);
  }

  async purchaseTimes(scope: TenantScope, ids: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    const purchases = await this.matching(scope, { types: ['stock-purchase'] })
      .select('entry.id', 'id')
      .addSelect('entry.occurredAt', 'occurredAt')
      .andWhere('entry.id = ANY(:ids)', { ids })
      .getRawMany<{ id: string; occurredAt: Date }>();
    return new Map(purchases.map(({ id, occurredAt }) => [id, occurredAt]));
  }

  async salaryDays(scope: TenantScope, { walletIds, from, before }: SalaryDaysFilter): Promise<readonly SalaryDay[]> {
    const days = await this.matching(scope, { walletIds, from, before, types: SALARY_TYPES })
      .select('entry.walletId', 'walletId')
      .addSelect('entry.currency', 'currency')
      .addSelect(DAY_SQL, 'day')
      .addSelect('SUM(entry.amount)', 'amount')
      .setParameter('zone', BUSINESS_TIME_ZONE)
      .groupBy('entry.walletId')
      .addGroupBy('entry.currency')
      .addGroupBy(DAY_SQL)
      .getRawMany<{ walletId: string; currency: WalletCurrency; day: string; amount: string }>();
    return days.map(({ amount, ...day }) => ({ ...day, amount: BigInt(amount) }));
  }

  async flows(scope: TenantScope, filter: LedgerFilter): Promise<readonly WalletFlow[]> {
    const rows = await this.matching(scope, filter)
      .select('entry.walletId', 'walletId')
      .addSelect(`COALESCE(SUM(entry.amount) FILTER (WHERE ${DIRECTION_SQL.in}), 0)`, 'in')
      .addSelect(`COALESCE(-SUM(entry.amount) FILTER (WHERE ${DIRECTION_SQL.out}), 0)`, 'out')
      .groupBy('entry.walletId')
      .getRawMany<{ walletId: string; in: string; out: string }>();
    return rows.map((flow) => ({ walletId: flow.walletId, in: BigInt(flow.in), out: BigInt(flow.out) }));
  }

  private matching(
    scope: TenantScope,
    { walletIds, types, direction, from, before }: LedgerFilter,
  ): SelectQueryBuilder<WalletTransactionEntity> {
    const matching = tenantQuery(scope, this.entries, 'entry');
    if (walletIds !== undefined) matching.andWhere('entry.walletId = ANY(:walletIds)', { walletIds });
    if (types !== undefined) matching.andWhere('entry.type = ANY(:types)', { types });
    if (direction !== undefined) matching.andWhere(DIRECTION_SQL[direction]);
    if (from !== undefined) matching.andWhere('entry.occurredAt >= :from', { from });
    if (before !== undefined) matching.andWhere('entry.occurredAt < :before', { before });
    return matching;
  }
}
