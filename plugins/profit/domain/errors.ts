import { DomainError, FINANCE_ERROR_CODES } from '@cod/shared';

export class ReportStoreNotFoundError extends DomainError {
  readonly code = FINANCE_ERROR_CODES.STORE_NOT_FOUND;

  constructor() {
    super('The business has no such store');
  }
}
