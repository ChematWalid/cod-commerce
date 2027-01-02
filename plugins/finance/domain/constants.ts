export const WALLET_TRANSACTION_TABLE = 'wallet_transaction';
export const WALLET_TRANSACTION_PREMAKE_MONTHS = 3;
export const WALLET_TRANSACTION_RETAIN_MONTHS = 12_000;

export const NO_MONEY = 0n;

export const WALLETS_MAX = 50;

export const FINANCE_METER_NAME = 'cod-platform';
export const FINANCE_METRICS = {
  ledgerEntries: 'finance_ledger_entries_total',
  events: 'finance_events_total',
  collections: 'finance_collections_total',
  dueEntries: 'finance_due_entries_total',
  expensesBooked: 'finance_expenses_booked_total',
  corrections: 'finance_corrections_total',
  collectionDuration: 'carrier_collection_duration_seconds',
} as const;
export const COLLECTION_DURATION_BUCKETS_S = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];
export const FINANCE_SPANS = {
  record: 'finance.collection.record',
  'opening-balance': 'finance.collection.opening-balance',
  undo: 'finance.collection.undo',
} as const;

export const EXPENSES_PROCESS_DUE_TASK_ID = 'expenses-process-due';
export const EXPENSES_PROCESS_DUE_SCHEDULE = '0 5 * * *';
export const EXPENSES_PROCESS_DUE_TIMEOUT_MS = 600_000;
export const EXPENSES_BOOK_DUE_SPAN = 'finance.expenses.book_due';

export const FINANCE_FAILURE_MAX_LENGTH = 200;
