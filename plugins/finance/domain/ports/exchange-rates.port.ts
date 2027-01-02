import type { TenantScope, WalletCurrency } from '@cod/shared';
import type { PagePosition, PageWindow } from '../page';
import type { ByWhom } from './expenses.port';

export interface NewExchangeRate {
  readonly currency: WalletCurrency;
  readonly dzdPer100: number;
  readonly validFrom: string;
}

export interface ListedExchangeRate extends NewExchangeRate, PagePosition {
  readonly actorId: string | null;
  readonly createdAt: Date;
}

export interface ExchangeRates {
  insert(tx: TenantScope, rate: NewExchangeRate & ByWhom): Promise<string>;
  isKnownOn(scope: TenantScope, currency: WalletCurrency, day: string): Promise<boolean>;
  isAnyOf(scope: TenantScope, currency: WalletCurrency): Promise<boolean>;
  latestFirst(scope: TenantScope, window: PageWindow): Promise<readonly ListedExchangeRate[]>;
}
