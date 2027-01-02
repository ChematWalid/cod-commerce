import type { CompensationEntryKind, MovementKind, PermissionKey, RefundEntryKind } from '@cod/shared';
import type { ChangeRight, CostRight } from '../domain/costs/expense';
import type { AmountChange } from '../domain/dues/compensation';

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
  viewSalaries: 'team.salaries.view',
  viewBuyPrices: 'inventory.buy-prices',
} as const satisfies Record<string, PermissionKey>;

const K = FINANCE_KEYS_OF;

export const SEES_BALANCES = [K.viewWallets, K.viewBuyPrices] as const;

export const SEES_SALARY_PAYMENTS = [K.viewSalaries, K.viewExpenses] as const;

export const SEES_OUTLOOK = [...SEES_BALANCES, K.viewExpenses] as const;

export const SEES_WORKING_MONEY = [K.viewCarrierCash, K.viewBuyPrices] as const;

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

export const KEY_OF_REFUND_ENTRY = {
  payment: K.recordRefunds,
  correction: K.correctRefunds,
  amount: K.correctRefunds,
} as const satisfies Record<RefundEntryKind, PermissionKey>;

export const KEY_OF_AMOUNT_CHANGE = {
  raised: K.recordCompensations,
  lowered: K.correctCompensations,
} as const satisfies Record<AmountChange, PermissionKey>;

export const KEYS_OF_COMPENSATION_ENTRY = {
  payment: [K.recordCompensations],
  'given-back': [K.recordCompensations],
  kept: [K.correctCompensations],
  correction: [K.correctCompensations],
  amount: [],
} as const satisfies Record<CompensationEntryKind, readonly PermissionKey[]>;

type KeysOf<Right extends string> = Readonly<Record<Right, readonly PermissionKey[]>>;

export const KEYS_TO_ADD_EXPENSE = {
  edit: [K.addExpenses],
  correct: [K.correctExpenses, K.viewExpenses],
} as const satisfies KeysOf<CostRight>;

export const KEYS_TO_CHANGE_EXPENSE = {
  edit: [K.editExpenses],
  correct: [K.correctExpenses],
  pay: [K.recordEntries],
} as const satisfies KeysOf<ChangeRight>;

export const KEYS_TO_SET_RATE = { edit: [K.editRates], correct: [K.correctRates] } as const satisfies KeysOf<CostRight>;
