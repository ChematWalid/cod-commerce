import { FINANCE_KEYS_OF } from '@cod/shared';

const { viewProfit, viewExpenses, viewRefunds, viewBuyPrices } = FINANCE_KEYS_OF;

export const PROFIT_KEYS = { viewProfit, viewExpenses, viewRefunds, viewBuyPrices } as const;
