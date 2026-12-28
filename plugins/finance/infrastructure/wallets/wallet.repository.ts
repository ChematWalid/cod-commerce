import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { WalletNotFoundError } from '../../domain/errors';
import type { WalletLockMode, Wallets } from '../../domain/ports/wallets.port';
import type { Wallet } from '../../domain/wallets/wallet';
import { WalletEntity } from './wallet.entity';

const LOCKS = { share: 'pessimistic_read', update: 'pessimistic_write' } as const;

@Injectable()
export class WalletRepository implements Wallets {
  private readonly wallets: TenantRepository<WalletEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.wallets = repositories.for(WalletEntity);
  }

  async ensureDefault(tx: TenantScope): Promise<Wallet> {
    return (await this.findDefault(tx)) ?? (await this.makeDefault(tx));
  }

  lock(tx: TenantScope, ids: readonly string[], mode: WalletLockMode): Promise<readonly Wallet[]> {
    return tenantQuery(tx, this.wallets, 'wallet')
      .andWhere('wallet.id = ANY(:ids)', { ids })
      .orderBy('wallet.id', 'ASC')
      .setLock(LOCKS[mode])
      .getMany();
  }

  all(scope: TenantScope): Promise<readonly Wallet[]> {
    return this.wallets.find(scope, { order: { isDefault: 'DESC', createdAt: 'ASC', id: 'ASC' } });
  }

  async insert(tx: TenantScope, { name, currency }: Pick<Wallet, 'name' | 'currency'>): Promise<string> {
    const id = this.ids.next();
    await this.wallets.insert(tx, { id, name, currency, isDefault: false, createdAt: new Date() });
    return id;
  }

  async change(tx: TenantScope, id: string, change: Partial<Pick<Wallet, 'name' | 'archivedAt'>>): Promise<void> {
    const changed = await this.wallets.update(tx, { id }, change);
    if (changed === 0) throw new WalletNotFoundError();
  }

  private findDefault(tx: TenantScope): Promise<Wallet | null> {
    return this.wallets.findOne(tx, { isDefault: true });
  }

  private async makeDefault(tx: TenantScope): Promise<Wallet> {
    await this.wallets.insertAbsent(tx, [
      { id: this.ids.next(), currency: PLATFORM_CURRENCY_CODE, isDefault: true, createdAt: new Date() },
    ]);
    const wallet = await this.findDefault(tx);
    if (wallet === null) throw new WalletNotFoundError();
    return wallet;
  }
}
