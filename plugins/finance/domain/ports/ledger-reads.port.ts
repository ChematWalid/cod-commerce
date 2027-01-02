import type { LedgerDirection, LedgerRowView, LedgerType, TenantScope, WalletCurrency } from '@cod/shared';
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

export type SalaryDaysFilter = Pick<LedgerFilter, 'walletIds' | 'from' | 'before'>;

export interface SalaryDay {
  readonly walletId: string;
  readonly currency: WalletCurrency;
  readonly day: string;
  readonly amount: bigint;
}

export interface LedgerReads {
  newestFirst(scope: TenantScope, filter: LedgerFilter, window: PageWindow): Promise<readonly LedgerRow[]>;
  purchaseTimes(scope: TenantScope, ids: readonly string[]): Promise<ReadonlyMap<string, Date>>;
  salaryDays(scope: TenantScope, filter: SalaryDaysFilter): Promise<readonly SalaryDay[]>;
  flows(scope: TenantScope, filter: LedgerFilter): Promise<readonly WalletFlow[]>;
}

export const LEDGER_READS: unique symbol = Symbol('LedgerReads');
