import type { TenantScope, WalletCurrency } from '@cod/shared';

export const CORRECTED_AMOUNTS = ['expense', 'salary', 'ad-spend'] as const;
export type CorrectedAmount = (typeof CORRECTED_AMOUNTS)[number];

export interface CorrectedAmountFacts {
  readonly kind: CorrectedAmount;
  readonly aboutId: string;
  readonly correctionId: string;
}

export interface PastRateFacts {
  readonly rateId: string;
  readonly currency: WalletCurrency;
  readonly validFrom: string;
}

export interface CorrectionSignals {
  amountCorrected(tx: TenantScope, facts: CorrectedAmountFacts): Promise<void>;
  pastRateChanged(tx: TenantScope, facts: PastRateFacts): Promise<void>;
}
