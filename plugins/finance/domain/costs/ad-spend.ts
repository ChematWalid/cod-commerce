import type { AdPlatform, WalletCurrency } from '@cod/shared';
import type { CostScope } from './expense';

export interface NewAdSpend extends CostScope {
  readonly platform: AdPlatform;
  readonly currency: WalletCurrency;
  readonly amount: number;
  readonly spentOn: string;
  readonly adId: string | null;
  readonly walletId: string | null;
  readonly note: string | null;
}
