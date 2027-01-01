import type { LedgerType, TenantScope, WalletCurrency } from '@cod/shared';
import type { FinanceChange } from './finance-activity.port';

export interface StandingAmount {
  readonly id: string;
  readonly standing: number;
  readonly walletId: string | null;
  readonly currency: WalletCurrency;
  readonly storeId: string | null;
}

export interface NewCorrection {
  readonly amount: number;
  readonly note: string;
  readonly actorId: number | undefined;
}

/** Amounts that were booked and are put right by a record about them. */
export interface BookedAmounts {
  readonly ledgerType: LedgerType;
  readonly change: FinanceChange;
  lockStanding(tx: TenantScope, id: string): Promise<StandingAmount>;
  appendCorrection(tx: TenantScope, id: string, correction: NewCorrection): Promise<string>;
}
