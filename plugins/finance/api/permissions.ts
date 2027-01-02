import {
  type CompensationEntryKind,
  FINANCE_KEYS_OF,
  type MovementKind,
  type PermissionKey,
  type RefundEntryKind,
} from '@cod/shared';
import type { AmountChange } from '../domain/dues/compensation';

export { FINANCE_KEYS_OF };

const K = FINANCE_KEYS_OF;

export const SEES_BALANCES = [K.viewWallets, K.viewBuyPrices] as const;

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
