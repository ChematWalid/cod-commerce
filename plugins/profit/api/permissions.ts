import type { PermissionKey } from '@cod/shared';

export const PROFIT_KEYS = {
  viewProfit: 'finance.profit.view',
  viewExpenses: 'finance.expenses.view',
  viewRefunds: 'finance.refunds.view',
  viewBuyPrices: 'inventory.buy-prices',
} as const satisfies Record<string, PermissionKey>;
