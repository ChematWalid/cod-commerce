/** The finance routes under the Vendure server; `:id` is a wallet's, `:agentId` a carrier account's. */
export const FINANCE_ROUTES = {
  wallets: '/finance/wallets',
  wallet: '/finance/wallets/:id',
  balance: '/finance/wallets/:id/balance',
  movements: '/finance/movements',
  transfers: '/finance/transfers',
  transactions: '/finance/transactions',
  charges: '/finance/carriers/:agentId/charges',
  chargePayments: '/finance/carriers/:agentId/charges/payments',
  chargeCorrection: '/finance/carriers/:agentId/charges/:entryId/correction',
  chargeUndo: '/finance/carriers/:agentId/charges/:entryId/undo',
  settings: '/finance/settings',
} as const;
