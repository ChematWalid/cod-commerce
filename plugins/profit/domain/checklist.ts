import { PROFIT_HEALTH_KEYS, type ProfitHealthItem, type ProfitHealthKey } from '@cod/shared';
import type { ReportRow } from './report-facts';

export interface Unpriced {
  readonly products: number;
  readonly packagings: number;
}

type Counts = Readonly<Record<Exclude<ProfitHealthKey, 'buy-prices'>, number>> & { readonly 'buy-prices': Unpriced };

export function checklistOf({
  'buy-prices': { products, packagings },
  ...counts
}: Counts): readonly ProfitHealthItem[] {
  const all: Readonly<Record<ProfitHealthKey, number>> = { ...counts, 'buy-prices': products + packagings };
  return PROFIT_HEALTH_KEYS.map((key) => ({
    ...{ key, count: all[key] },
    ...(key === 'buy-prices' && packagings > 0 && { packagings }),
  })).filter(({ count }) => count > 0);
}

export function unpricedIn(rows: readonly ReportRow[]): Unpriced {
  const counted = rows.filter(({ isShared }) => !isShared);
  return {
    products: new Set(counted.flatMap(({ unpricedProductIds }) => unpricedProductIds)).size,
    packagings: new Set(counted.flatMap(({ unpricedPackagingIds }) => unpricedPackagingIds)).size,
  };
}

export function isAnyUnpriced(rows: readonly ReportRow[]): boolean {
  const { products, packagings } = unpricedIn(rows);
  return products + packagings > 0;
}
