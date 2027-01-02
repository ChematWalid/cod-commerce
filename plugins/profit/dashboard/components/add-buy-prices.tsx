import type { ReactNode } from 'react';
import { GoTo } from './go-to';

const BUY_PRICES_LINK = { to: '/inventory', search: { stores: 'all' } } as const;

export function AddBuyPrices(): ReactNode {
  return <GoTo labelId="profit.add-buy-prices" place={BUY_PRICES_LINK} />;
}
