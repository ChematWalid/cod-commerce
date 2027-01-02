import { FINANCE_KEYS_OF } from '@cod/shared';

const { viewProfit, viewExpenses, viewRefunds } = FINANCE_KEYS_OF;

export const PROFIT_KEYS = { viewProfit, viewExpenses, viewRefunds, viewBuyPrices: 'inventory.buy-prices' } as const;
