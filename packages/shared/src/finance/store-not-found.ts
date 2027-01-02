import { DomainError } from '../errors/domain-error';
import { FINANCE_ERROR_CODES } from './error-codes';

/** A store named in a finance or profit request that the business does not have. */
export class StoreNotFoundError extends DomainError {
  readonly code = FINANCE_ERROR_CODES.STORE_NOT_FOUND;

  constructor() {
    super('The business has no such store');
  }
}
