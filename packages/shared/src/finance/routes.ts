/** The finance routes under the Vendure server; `:id` is a wallet's. */
export const FINANCE_ROUTES = {
  wallets: '/finance/wallets',
  wallet: '/finance/wallets/:id',
  balance: '/finance/wallets/:id/balance',
  movements: '/finance/movements',
  transfers: '/finance/transfers',
  transactions: '/finance/transactions',
} as const;
