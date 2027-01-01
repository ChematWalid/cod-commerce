import type { LedgerDirection, LedgerRowView, LedgerType, TenantScope } from '@cod/shared';
import type { PagePosition, PageWindow } from '../page';
import type { WalletFlow } from '../wallets/totals';

export interface LedgerFilter {
  readonly walletIds?: readonly string[];
  readonly types?: readonly LedgerType[];
  readonly direction?: LedgerDirection;
  readonly from?: Date;
  readonly before?: Date;
}

export type LedgerRow = Omit<LedgerRowView, 'occurredAt'> & PagePosition;

export interface LedgerReads {
  newestFirst(scope: TenantScope, filter: LedgerFilter, window: PageWindow): Promise<readonly LedgerRow[]>;
  flows(scope: TenantScope, filter: LedgerFilter): Promise<readonly WalletFlow[]>;
}

export const LEDGER_READS: unique symbol = Symbol('LedgerReads');
