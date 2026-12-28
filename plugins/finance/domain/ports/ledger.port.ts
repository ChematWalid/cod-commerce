import type { TenantScope } from '@cod/shared';
import type { LedgerEntry } from '../wallets/ledger-types';

export interface Ledger {
  postToOpenWallet(tx: TenantScope, entry: LedgerEntry): Promise<string>;
  balances(scope: TenantScope, walletIds?: readonly string[]): Promise<ReadonlyMap<string, bigint>>;
}

export const LEDGER: unique symbol = Symbol('Ledger');
