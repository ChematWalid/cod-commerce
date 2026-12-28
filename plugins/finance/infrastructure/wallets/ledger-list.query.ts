import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import type { LedgerFilter, LedgerReads, LedgerRow, LedgerWindow } from '../../domain/ports/ledger-reads.port';
import type { WalletFlow } from '../../domain/wallets/totals';
import { WalletTransactionEntity } from './wallet-transaction.entity';

const DIRECTION_SQL = { in: 'entry.amount > 0', out: 'entry.amount < 0' } as const;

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

  async newestFirst(
    scope: TenantScope,
    filter: LedgerFilter,
    { after, limit }: LedgerWindow,
  ): Promise<readonly LedgerRow[]> {
    const page = this.matching(scope, filter)
      .orderBy('entry.occurredAt', 'DESC')
      .addOrderBy('entry.id', 'DESC')
      .limit(limit);
    if (after !== undefined) {
      page.andWhere('(entry.occurredAt, entry.id) < (CAST(:afterAt AS timestamptz), CAST(:afterId AS bigint))', {
        afterAt: after.occurredAt,
        afterId: after.id,
      });
    }
    return (await page.getMany()).map(rowOf);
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
