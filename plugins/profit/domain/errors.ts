import { DomainError, FINANCE_ERROR_CODES } from '@cod/shared';

export class ProfitRangeTooLargeError extends DomainError {
  readonly code = FINANCE_ERROR_CODES.RANGE_TOO_LARGE;

  constructor() {
    super('The range holds more orders than one request may work out');
  }
}
