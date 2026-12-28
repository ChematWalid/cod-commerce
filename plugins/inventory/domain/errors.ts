import { DomainError } from '@cod/shared';
import type { Movement } from './movement-types';

export class MovementNotAllowedError extends DomainError {
  readonly code = 'inventory.movement-not-allowed';

  constructor({ reason, bucket, direction, quantity }: Movement) {
    super(`A "${reason}" movement cannot be ${bucket} ${direction} ${String(quantity)}`);
  }
}

export class DamagedBelowZeroError extends DomainError {
  readonly code = 'inventory.damaged-below-zero';

  constructor(damaged: number, change: number) {
    super(`${String(damaged)} damaged units cannot change by ${String(change)}`);
  }
}

export class StockItemNotFoundError extends DomainError {
  readonly code = 'inventory.item-not-found';

  constructor() {
    super('The variant has no inventory in this store');
  }
}

export class StockTransactionRequiredError extends DomainError {
  readonly code = 'inventory.transaction-required';

  constructor() {
    super('A stock movement is recorded inside the transaction that holds the stock lock');
  }
}
