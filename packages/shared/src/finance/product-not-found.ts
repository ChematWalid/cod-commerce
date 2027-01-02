import { DomainError } from '../errors/domain-error';
import { FINANCE_ERROR_CODES } from './error-codes';

/** A product named in a finance or profit request that the business does not have. */
export class ProductNotFoundError extends DomainError {
  readonly code = FINANCE_ERROR_CODES.PRODUCT_NOT_FOUND;

  constructor() {
    super('The business has no such product');
  }
}
