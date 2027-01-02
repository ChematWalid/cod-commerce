import type { TenantScope } from '@cod/shared';
import type { Wallet } from '../wallets/wallet';

export type WalletLockMode = 'share' | 'update';

export interface Wallets {
  ensureDefault(tx: TenantScope): Promise<Wallet>;
  lock(tx: TenantScope, ids: readonly string[], mode: WalletLockMode): Promise<readonly Wallet[]>;
  all(scope: TenantScope): Promise<readonly Wallet[]>;
  insert(tx: TenantScope, wallet: Pick<Wallet, 'name' | 'currency'>): Promise<string>;
  change(tx: TenantScope, id: string, change: Partial<Pick<Wallet, 'name' | 'archivedAt'>>): Promise<void>;
}

export const WALLETS: unique symbol = Symbol('Wallets');
