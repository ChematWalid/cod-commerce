import type { MovementKind, PermissionKey } from '@cod/shared';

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
  recordRefunds: 'finance.refunds.record',
  recordCompensations: 'finance.compensations.record',
  viewBuyPrices: 'inventory.buy-prices',
} as const satisfies Record<string, PermissionKey>;

const K = FINANCE_KEYS_OF;

export const SEES_BALANCES = [K.viewWallets, K.viewBuyPrices] as const;

export const NAMES_A_WALLET = [
  K.viewWallets,
  K.manageWallets,
  K.correctWallets,
  K.recordEntries,
  K.recordTransfers,
  K.recordCollections,
  K.payCharges,
  K.recordRefunds,
  K.recordCompensations,
] as const;

export const KEY_OF_MOVEMENT = {
  'add-cash': K.recordEntries,
  spend: K.recordEntries,
  'capital-add': K.correctWallets,
  'capital-reduce': K.correctWallets,
} as const satisfies Record<MovementKind, PermissionKey>;
