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
  addExpenses: 'finance.expenses.add',
  editExpenses: 'finance.expenses.edit',
  correctExpenses: 'finance.expenses.correct',
  viewAdSpend: 'finance.ad-spend.view',
  recordAdSpend: 'finance.ad-spend.record',
  correctAdSpend: 'finance.ad-spend.correct',
  editRates: 'finance.exchange-rates.edit',
  correctRates: 'finance.exchange-rates.correct',
  viewProfit: 'finance.profit.view',
  viewSalaries: 'team.salaries.view',
  viewBuyPrices: 'inventory.buy-prices',
} as const satisfies Record<string, PermissionKey>;

/** Any of these opens the search for the product a cost or ad spend is for. */
export const TIES_TO_A_PRODUCT = [
  FINANCE_KEYS_OF.addExpenses,
  FINANCE_KEYS_OF.correctExpenses,
  FINANCE_KEYS_OF.recordAdSpend,
  FINANCE_KEYS_OF.correctAdSpend,
] as const;

/** Any of these opens the names of the wallets; what is in them is {@link FINANCE_KEYS_OF}'s `viewWallets`. */
export const NAMES_A_WALLET = [
  FINANCE_KEYS_OF.viewWallets,
  FINANCE_KEYS_OF.manageWallets,
  FINANCE_KEYS_OF.correctWallets,
  FINANCE_KEYS_OF.recordEntries,
  FINANCE_KEYS_OF.recordTransfers,
  FINANCE_KEYS_OF.recordCollections,
  FINANCE_KEYS_OF.payCharges,
  FINANCE_KEYS_OF.recordRefunds,
  FINANCE_KEYS_OF.recordCompensations,
] as const;
