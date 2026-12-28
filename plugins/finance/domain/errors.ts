import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';

export class InvalidAmountError extends DomainError {
  readonly code = C.INVALID_AMOUNT;

  constructor() {
    super('An amount is a whole number other than 0');
  }
}

export class CurrencyMismatchError extends DomainError {
  readonly code = C.CURRENCY_MISMATCH;

  constructor() {
    super("The entry is not in the wallet's currency");
  }
}

export class WalletNotFoundError extends DomainError {
  readonly code = C.WALLET_NOT_FOUND;

  constructor() {
    super('The business has no such wallet');
  }
}

export class WalletArchivedError extends DomainError {
  readonly code = C.WALLET_ARCHIVED;

  constructor() {
    super('An archived wallet takes no entry');
  }
}

export class IdempotencyKeyReusedError extends DomainError {
  readonly code = C.IDEMPOTENCY_KEY_REUSED;

  constructor() {
    super('The idempotency key belongs to another request');
  }
}

export class FinanceTransactionRequiredError extends DomainError {
  readonly code = 'finance.transaction-required';

  constructor() {
    super('A key and a ledger entry are written inside the transaction of what they record');
  }
}

export class FinanceKeyMissingError extends DomainError {
  readonly code = 'finance.key-missing';

  constructor() {
    super('A key that was just claimed cannot be read');
  }
}

export class FinanceKeyNotOpenError extends DomainError {
  readonly code = 'finance.key-not-open';

  constructor() {
    super('A result is written once, on a key that was claimed');
  }
}
