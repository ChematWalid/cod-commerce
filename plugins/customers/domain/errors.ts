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

/** A phone search sent in a URL (400): it would land in access logs; `POST /customers/search` takes it in the body. */
export class CustomerPhoneSearchInQueryError extends DomainError {
  readonly code = CUSTOMERS_ERROR_CODES.PHONE_SEARCH_IN_QUERY;

  constructor() {
    super('A phone search belongs in the body of a POST, never in the URL');
  }
}

/** The Blocked filter from a caller who may not learn ban standings (403, D4718). */
export class CustomerStandingForbiddenError extends DomainError {
  readonly code = CUSTOMERS_ERROR_CODES.STANDING_FORBIDDEN;

  constructor() {
    super('The caller may not learn ban standings');
  }
}

/** The block's cancels would be refused (issue 619), so nothing is banned; `code` is the order refusal's. */
export class BlockCancelRefusedError extends DomainError {
  constructor(readonly code: string) {
    super(`The block's cancel was refused: ${code}`);
  }
}

/** A committed ban or unban whose activity row could not be written; `cause` is what the caller is answered with. */
export class BlockAuditError extends Error {
  constructor(cause: unknown) {
    super('The ban changed but its activity row could not be written', { cause });
  }
}
