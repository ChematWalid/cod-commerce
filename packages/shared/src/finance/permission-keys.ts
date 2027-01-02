import type { PermissionKey } from '../permissions/catalog';

/** The permission of each job in finance, one name for the server and the dashboard. */
export const FINANCE_KEYS_OF = {
  viewCarrierCash: 'finance.carrier-cash.view',
  viewWallets: 'finance.wallets.view',
  manageWallets: 'finance.wallets.manage',
  correctWallets: 'finance.wallets.correct',
  recordEntries: 'finance.entries.record',
  recordTransfers: 'finance.transfers.record',
  recordCollections: 'finance.collections.record',
  payCharges: 'finance.carrier-charges.pay',
  undoCollections: 'finance.collections.undo',
  correctCarrierBalance: 'finance.carrier-balance.correct',
  editSettings: 'finance.settings.edit',
  viewRefunds: 'finance.refunds.view',
  recordRefunds: 'finance.refunds.record',
  correctRefunds: 'finance.refunds.correct',
  recordCompensations: 'finance.compensations.record',
  correctCompensations: 'finance.compensations.correct',
  viewExpenses: 'finance.expenses.view',
  viewBuyPrices: 'inventory.buy-prices',
} as const satisfies Record<string, PermissionKey>;
