import type { LedgerType, TenantScope, WalletCurrency } from '@cod/shared';
import type { CorrectedAmount } from './correction-signals.port';
import type { FinanceChange } from './finance-activity.port';

export interface StandingAmount {
  readonly id: string;
  readonly standing: number;
  readonly walletId: string | null;
  readonly currency: WalletCurrency;
  readonly storeId: string | null;
  readonly paidToAdministratorId?: number;
}

export interface NewCorrection {
  readonly amount: number;
  readonly note: string;
  readonly actorId: number | undefined;
}

export interface BookedAmounts {
  readonly kind: CorrectedAmount;
  readonly ledgerType: LedgerType;
  readonly change: FinanceChange;
  lockStanding(tx: TenantScope, id: string): Promise<StandingAmount>;
  appendCorrection(tx: TenantScope, id: string, correction: NewCorrection): Promise<string>;
}
