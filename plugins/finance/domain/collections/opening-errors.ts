import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';

export class OpeningBalanceAfterMoneyError extends DomainError {
  readonly code = C.OPENING_BALANCE_AFTER_MONEY;

  constructor() {
    super('An opening balance comes before any payout or charge paid in cash of its carrier');
  }
}

export class OpeningBalanceRecordedError extends DomainError {
  readonly code = C.OPENING_BALANCE_RECORDED;

  constructor() {
    super('A carrier has one opening balance');
  }
}
