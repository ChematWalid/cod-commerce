import type { TenantScope } from '@cod/shared';

export interface WalletUses {
  isInUse(tx: TenantScope, walletId: string): Promise<boolean>;
}

export const WALLET_USES: unique symbol = Symbol('WalletUses');
