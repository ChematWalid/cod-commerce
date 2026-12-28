import type { LedgerDirection, LedgerRowView, LedgerType, TenantScope } from '@cod/shared';
import type { WalletFlow } from '../wallets/totals';

export interface LedgerFilter {
  readonly walletIds?: readonly string[];
  readonly types?: readonly LedgerType[];
  readonly direction?: LedgerDirection;
  readonly from?: Date;
  readonly before?: Date;
}

export interface LedgerPosition {
  readonly occurredAt: Date;
  readonly id: string;
}

export interface LedgerWindow {
  readonly after?: LedgerPosition;
  readonly limit: number;
}

export type LedgerRow = Omit<LedgerRowView, 'occurredAt'> & LedgerPosition;

export interface LedgerReads {
  newestFirst(scope: TenantScope, filter: LedgerFilter, window: LedgerWindow): Promise<readonly LedgerRow[]>;
  flows(scope: TenantScope, filter: LedgerFilter): Promise<readonly WalletFlow[]>;
}

export const LEDGER_READS: unique symbol = Symbol('LedgerReads');
