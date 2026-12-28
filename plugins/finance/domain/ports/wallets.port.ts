import type { TenantScope } from '@cod/shared';
import type { Wallet } from '../wallets/wallet';

export type WalletLockMode = 'share' | 'update';

export interface Wallets {
  ensureDefault(tx: TenantScope): Promise<Wallet>;
  lock(tx: TenantScope, ids: readonly string[], mode: WalletLockMode): Promise<readonly Wallet[]>;
}

export const WALLETS: unique symbol = Symbol('Wallets');
