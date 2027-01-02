import type { TenantScope } from '@cod/shared';
import type { LedgerEntry } from '../wallets/ledger-types';
import type { WalletSums } from '../wallets/totals';

export interface Ledger {
  postToOpenWallet(tx: TenantScope, entry: LedgerEntry): Promise<string>;
  postCorrection(tx: TenantScope, entry: LedgerEntry): Promise<string>;
  walletOfGroup(scope: TenantScope, groupId: string, occurredAt: Date): Promise<string>;
  walletOfEntry(scope: TenantScope, id: string, occurredAt: Date): Promise<string>;
  balances(scope: TenantScope, walletIds?: readonly string[]): Promise<ReadonlyMap<string, WalletSums>>;
}

export const LEDGER: unique symbol = Symbol('Ledger');
