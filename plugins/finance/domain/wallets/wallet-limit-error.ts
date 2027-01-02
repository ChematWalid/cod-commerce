import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';

export class WalletLimitReachedError extends DomainError {
  readonly code = C.WALLET_LIMIT_REACHED;

  constructor() {
    super('The business has as many wallets as it may have, archived ones included');
  }
}
