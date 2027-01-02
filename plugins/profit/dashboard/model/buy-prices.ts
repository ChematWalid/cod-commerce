import { MISSING_BUY_PRICES_PATH, type ProfitHealthItem, urlParamsOf, type Words } from '@cod/shared';
import type { ReportParams } from './report-search';

export const buyPricesPlaceOf = ({ storeId: store, from, to }: ReportParams) => ({
  to: MISSING_BUY_PRICES_PATH,
  search: urlParamsOf({ from, to, store }),
});

export function unpricedWordsOf({ count, packagings = 0 }: ProfitHealthItem): readonly Words[] {
  const products = count - packagings;
  return [
    ...(products > 0 ? [{ id: 'profit.missing-buy-prices', values: { count: products } }] : []),
    ...(packagings > 0 ? [{ id: 'profit.missing-packaging-prices', values: { count: packagings } }] : []),
  ];
}
