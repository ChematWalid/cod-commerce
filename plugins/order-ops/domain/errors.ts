import { type CodOrderState, DomainError } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from './constants';

/** The order cannot move from its state to the asked one (ADR 0009 §1): a shipped order is never cancelled, say. */
export class IllegalTransitionError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ILLEGAL_TRANSITION;
  constructor(
    readonly from: CodOrderState,
    readonly to: CodOrderState,
  ) {
    super(`An order cannot move from ${from} to ${to}`);
  }
}

/** The business requires a cancel reason and the cancel names none. */
export class CancelReasonRequiredError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CANCEL_REASON_REQUIRED;
  constructor() {
    super('Cancelling needs a reason');
  }
}

/** The chosen reason asks for a note and the cancel carries none. */
export class CancelNoteRequiredError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CANCEL_NOTE_REQUIRED;
  constructor() {
    super('This cancel reason needs a note');
  }
}

/** The chosen reason is archived: kept on past orders, never chosen again. */
export class CancelReasonArchivedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CANCEL_REASON_ARCHIVED;
  constructor() {
    super('This cancel reason is archived');
  }
}

/**
 * A placed order of a store moved in Vendure but has no `cod_order` row: the read model drifted. The move is rolled
 * back rather than left unprojected.
 */
export class CodOrderRowMissingError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.COD_ORDER_ROW_MISSING;
  constructor(readonly orderId: string) {
    super(`Order ${orderId} has no cod_order row`);
  }
}

/** The chosen reason is not one of the business's; a foreign or malformed id answers the same. */
export class CancelReasonUnknownError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CANCEL_REASON_UNKNOWN;
  constructor() {
    super('No such cancel reason');
  }
}
