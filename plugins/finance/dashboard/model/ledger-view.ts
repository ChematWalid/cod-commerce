import type { LedgerDirection, LedgerType } from '@cod/shared';

export const LEDGER_TYPE_IDS: Readonly<Record<LedgerType, string>> = {
  'stock-purchase': 'finance.type-stock-purchase',
  'stock-purchase-correction': 'finance.type-stock-purchase-correction',
  'carrier-payout': 'finance.type-carrier-payout',
  'carrier-charge-paid': 'finance.type-carrier-charge-paid',
  'add-cash': 'finance.type-add-cash',
  spend: 'finance.type-spend',
  'transfer-in': 'finance.type-transfer-in',
  'transfer-out': 'finance.type-transfer-out',
  'balance-correction': 'finance.type-balance-correction',
  'capital-add': 'finance.type-capital-add',
  'capital-reduce': 'finance.type-capital-reduce',
  'buyer-refund': 'finance.type-buyer-refund',
  'carrier-compensation': 'finance.type-carrier-compensation',
  'carrier-compensation-returned': 'finance.type-carrier-compensation-returned',
  expense: 'finance.type-expense',
  'expense-correction': 'finance.type-expense-correction',
  'ad-spend': 'finance.type-ad-spend',
  'ad-spend-correction': 'finance.type-ad-spend-correction',
  salary: 'finance.type-salary',
  'salary-correction': 'finance.type-salary-correction',
  undo: 'finance.type-undo',
};

export const DIRECTION_IDS: Readonly<Record<LedgerDirection, string>> = {
  in: 'finance.flow-in',
  out: 'finance.flow-out',
};
