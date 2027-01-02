import type { PermissionKey } from '@cod/shared';

export const FINANCE_KEYS = {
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

export const FINANCE_QUERY_KEY = ['finance'] as const;
export const COLLECTION_PREVIEW_QUERY_KEY = ['finance-collection-preview'] as const;
export const TYPING_DELAY_MS = 400;
export const COSTS_PATH = '/finance/costs';

export const WIDER_THAN_A_PHONE = '(min-width: 40rem)';

export const PAGE_ELEMENT_ID = 'finance-page';
export const WALLETS_PAGE_ID = 'finance-wallets';
export const WALLETS_PAGE_TEST_ID = 'finance-wallets-page';
export const MONEY_MAP_TEST_ID = 'finance-money-map';
export const OUTLOOK_TEST_ID = 'finance-outlook';
export const WALLET_TEST_ID = 'finance-wallet';
export const LEDGER_ROW_TEST_ID = 'finance-ledger-row';
export const CARRIER_TEST_ID = 'finance-carrier';
export const CHARGE_TEST_ID = 'finance-charge';
export const PAYOUT_TEST_ID = 'finance-payout';
export const REFUND_TEST_ID = 'finance-refund';
export const COMPENSATION_TEST_ID = 'finance-compensation';
export const DIALOG_TEST_ID = 'finance-dialog';
