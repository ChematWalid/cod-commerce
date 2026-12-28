export const FINANCE_ERROR_CODES = {
  INVALID_INPUT: 'finance.invalid-input',
  INVALID_AMOUNT: 'finance.invalid-amount',
  CURRENCY_MISMATCH: 'finance.currency-mismatch',
  SAME_WALLET: 'finance.same-wallet',
  WALLET_NOT_FOUND: 'finance.wallet-not-found',
  WALLET_ARCHIVED: 'finance.wallet-archived',
  WALLET_IS_DEFAULT: 'finance.wallet-is-default',
  WALLET_NOT_EMPTY: 'finance.wallet-not-empty',
  WALLET_IN_USE: 'finance.wallet-in-use',
  IDEMPOTENCY_KEY_REUSED: 'finance.idempotency-key-reused',
  CONFLICT: 'finance.conflict',
} as const;
