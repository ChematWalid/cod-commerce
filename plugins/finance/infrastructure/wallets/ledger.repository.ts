import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { FindOptionsWhere } from 'typeorm';
import { LedgerGroupMissingError, WalletNotFoundError } from '../../domain/errors';
import type { Ledger } from '../../domain/ports/ledger.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import { CAPITAL_TYPES, type LedgerEntry } from '../../domain/wallets/ledger-types';
import type { WalletSums } from '../../domain/wallets/totals';
import { correctable, postable } from '../../domain/wallets/wallet';
import { FinanceSignals } from '../finance.signals';
import { WalletTransactionEntity } from './wallet-transaction.entity';

@Injectable()
export class LedgerRepository implements Ledger {
  private readonly entries: TenantRepository<WalletTransactionEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(WALLETS) private readonly wallets: Wallets,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly signals: FinanceSignals,
  ) {
    this.entries = repositories.for(WalletTransactionEntity);
  }

  postToOpenWallet(tx: TenantScope, entry: LedgerEntry): Promise<string> {
    return this.posted(tx, entry, postable);
  }

  postCorrection(tx: TenantScope, entry: LedgerEntry): Promise<string> {
    return this.posted(tx, entry, correctable);
  }

  private async posted(tx: TenantScope, entry: LedgerEntry, checked: typeof postable): Promise<string> {
    const [wallet] = await this.wallets.lock(tx, [entry.walletId], 'share');
    if (wallet === undefined) throw new WalletNotFoundError();
    const { item, amount, ...facts } = checked(entry, wallet);
    const id = this.ids.next();
    await this.entries.insert(tx, { ...facts, ...item, amount: String(amount), id, recordedAt: new Date() });
    await this.signals.posted(tx, id, entry);
    return id;
  }

  walletOfGroup(scope: TenantScope, groupId: string, occurredAt: Date): Promise<string> {
    return this.walletWhere(scope, { groupId, occurredAt });
  }

  walletOfEntry(scope: TenantScope, id: string, occurredAt: Date): Promise<string> {
    return this.walletWhere(scope, { id, occurredAt });
  }

  private async walletWhere(scope: TenantScope, where: FindOptionsWhere<WalletTransactionEntity>): Promise<string> {
    const entry = await this.entries.findOne(scope, where);
    if (entry === null) throw new LedgerGroupMissingError();
    return entry.walletId;
  }

  async balances(scope: TenantScope, walletIds?: readonly string[]): Promise<ReadonlyMap<string, WalletSums>> {
    const sums = tenantQuery(scope, this.entries, 'entry')
      .select('entry.walletId', 'walletId')
      .addSelect('SUM(entry.amount)', 'balance')
      .addSelect('SUM(entry.amount) FILTER (WHERE entry.type = ANY(:capitalTypes))', 'capital')
      .setParameter('capitalTypes', CAPITAL_TYPES)
      .groupBy('entry.walletId');
    if (walletIds !== undefined) sums.andWhere('entry.walletId = ANY(:walletIds)', { walletIds });
    const rows = await sums.getRawMany<{ walletId: string; balance: string; capital: string | null }>();
    return new Map(
      rows.map(({ walletId, balance, capital }) => [
        walletId,
        { walletId, balance: BigInt(balance), capital: capital === null ? null : BigInt(capital) },
      ]),
    );
  }
}
