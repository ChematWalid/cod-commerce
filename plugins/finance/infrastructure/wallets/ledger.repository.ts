import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { WalletNotFoundError } from '../../domain/errors';
import type { Ledger } from '../../domain/ports/ledger.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import type { LedgerEntry } from '../../domain/wallets/ledger-types';
import { postable } from '../../domain/wallets/wallet';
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

  async postToOpenWallet(tx: TenantScope, entry: LedgerEntry): Promise<string> {
    const [wallet] = await this.wallets.lock(tx, [entry.walletId], 'share');
    if (wallet === undefined) throw new WalletNotFoundError();
    const { item, amount, ...facts } = postable(entry, wallet);
    const id = this.ids.next();
    await this.entries.insert(tx, { ...facts, ...item, amount: String(amount), id, recordedAt: new Date() });
    await this.signals.posted(tx, id, entry);
    return id;
  }

  async balances(scope: TenantScope, walletIds?: readonly string[]): Promise<ReadonlyMap<string, bigint>> {
    const sums = tenantQuery(scope, this.entries, 'entry')
      .select('entry.walletId', 'walletId')
      .addSelect('SUM(entry.amount)', 'balance')
      .groupBy('entry.walletId');
    if (walletIds !== undefined) sums.andWhere('entry.walletId = ANY(:walletIds)', { walletIds });
    const rows = await sums.getRawMany<{ walletId: string; balance: string }>();
    return new Map(rows.map(({ walletId, balance }) => [walletId, BigInt(balance)]));
  }
}
