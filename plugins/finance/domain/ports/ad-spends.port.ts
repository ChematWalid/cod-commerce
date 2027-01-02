import type { AdOfProductView, TenantScope, WalletCurrency } from '@cod/shared';
import type { NewAdSpend } from '../costs/ad-spend';
import type { Correction } from '../costs/correction';
import type { PagePosition, PageWindow } from '../page';
import type { BookedDays, ByWhom } from './expenses.port';

export interface ListedAdSpend extends NewAdSpend, PagePosition {
  readonly actorId: string | null;
  readonly dzdPer100: number | null;
  readonly corrections: readonly Correction[];
}

export interface AdSpends {
  insert(tx: TenantScope, spend: NewAdSpend & ByWhom): Promise<string>;
  isAnyIn(scope: TenantScope, currency: WalletCurrency): Promise<boolean>;
  latestFirst(scope: TenantScope, days: BookedDays, window: PageWindow): Promise<readonly ListedAdSpend[]>;
}

export interface ProductAds {
  isOf(scope: TenantScope, productId: string, adId: string): Promise<boolean>;
  of(scope: TenantScope, productId: string, limit: number): Promise<readonly AdOfProductView[]>;
}
