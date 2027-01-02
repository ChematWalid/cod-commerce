import { DomainError, INVENTORY_ERROR_CODES as C } from '@cod/shared';

export class PackagingNotFoundError extends DomainError {
  readonly code = C.PACKAGING_NOT_FOUND;

  constructor() {
    super('The store has no such packaging');
  }
}

export class PackagingProductNotFoundError extends DomainError {
  readonly code = C.PACKAGING_PRODUCT_NOT_FOUND;

  constructor() {
    super('A packaging is linked to products of its own store only');
  }
}

export class TooManyPackagingsError extends DomainError {
  readonly code = C.TOO_MANY_PACKAGINGS;

  constructor() {
    super('The store has as many packagings as it can have');
  }
}
