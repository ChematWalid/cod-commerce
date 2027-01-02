import { DomainError } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../constants';

/** The order has no pending twin the caller can reach, or the two orders are no longer twins (D4807, 409). */
export class OrderMergeNoTwinError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_MERGE_NO_TWIN;
  constructor() {
    super('This order has no duplicate to merge with');
  }
}

/** One order of a merge is no longer pending (D4803, 409); nothing was written. */
export class OrderMergeNotPendingError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_MERGE_NOT_PENDING;
  constructor() {
    super('An order of this merge is no longer pending');
  }
}

/** Both carts summed go over the quote bounds (D2429, 422); nothing was written. */
export class OrderMergeTooLargeError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_MERGE_TOO_LARGE;
  constructor() {
    super('These two orders together are too large to merge');
  }
}
