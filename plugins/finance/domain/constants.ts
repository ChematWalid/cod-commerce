export const WALLET_TRANSACTION_TABLE = 'wallet_transaction';
export const WALLET_TRANSACTION_PREMAKE_MONTHS = 3;
export const WALLET_TRANSACTION_RETAIN_MONTHS = 12_000;

export const NO_MONEY = 0n;

export const FINANCE_METER_NAME = 'cod-platform';
export const FINANCE_METRICS = {
  ledgerEntries: 'finance_ledger_entries_total',
  events: 'finance_events_total',
  collections: 'finance_collections_total',
  dueEntries: 'finance_due_entries_total',
  expensesBooked: 'finance_expenses_booked_total',
} as const;
export const FINANCE_SPANS = {
  record: 'finance.collection.record',
  openingBalance: 'finance.collection.opening-balance',
  undo: 'finance.collection.undo',
} as const;

export const EXPENSES_PROCESS_DUE_TASK_ID = 'expenses-process-due';
export const EXPENSES_PROCESS_DUE_SCHEDULE = '0 5 * * *';
export const EXPENSES_PROCESS_DUE_TIMEOUT_MS = 600_000;

export const FINANCE_FAILURE_MAX_LENGTH = 200;
