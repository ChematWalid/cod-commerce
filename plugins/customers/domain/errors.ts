import { CUSTOMERS_ERROR_CODES, DomainError } from '@cod/shared';

/** The caller holds no customers grant on the store or business it acts on (403). */
export class CustomersForbiddenError extends DomainError {
  readonly code = CUSTOMERS_ERROR_CODES.FORBIDDEN;

  constructor() {
    super('The caller holds no customers grant here');
  }
}

/** No customer of the caller's business within its stores has this id (404), another business's included. */
export class CustomerNotFoundError extends DomainError {
  readonly code = CUSTOMERS_ERROR_CODES.NOT_FOUND;

  constructor() {
    super('No such customer');
  }
}

/** A search by phone from a caller who sees masked phones only (403, D4703): its answer would reveal the number. */
export class CustomerPhoneSearchForbiddenError extends DomainError {
  readonly code = CUSTOMERS_ERROR_CODES.PHONE_SEARCH_FORBIDDEN;

  constructor() {
    super('A masked viewer cannot search by phone');
  }
}

/** The Blocked filter from a caller who may not learn ban standings (403, D4718). */
export class CustomerStandingForbiddenError extends DomainError {
  readonly code = CUSTOMERS_ERROR_CODES.STANDING_FORBIDDEN;

  constructor() {
    super('The caller may not learn ban standings');
  }
}
