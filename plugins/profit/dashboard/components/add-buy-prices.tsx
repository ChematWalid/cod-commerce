import type { ReactNode } from 'react';
import { buyPricesPlaceOf } from '../model/buy-prices';
import type { ReportParams } from '../model/report-search';
import { GoTo } from './go-to';

export function AddBuyPrices({ params }: { readonly params: ReportParams }): ReactNode {
  return <GoTo labelId="profit.add-buy-prices" place={buyPricesPlaceOf(params)} />;
}
