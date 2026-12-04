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

/**
 * The order's `cod_order` row was not in the move's `from` state, or already in its `to` state: another transition of
 * the order committed first (a double click, two staff). Thrown so this one rolls back with its stock moves.
 */
export class OrderMoveConflictError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.MOVE_CONFLICT;
  constructor(
    readonly orderId: string,
    readonly from: CodOrderState,
    readonly to: CodOrderState,
  ) {
    super(`Order ${orderId} is no longer ${from}; its move to ${to} lost to another`);
  }
}

/** The order's channels belong to more than one store; it is not projected onto a guessed one. */
export class OrderStoreAmbiguousError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_STORE_AMBIGUOUS;
  constructor(readonly orderId: string) {
    super(`Order ${orderId} is on the channels of more than one store`);
  }
}

/** The chosen reason is not one of the business's; a foreign or malformed id answers the same. */
export class CancelReasonUnknownError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CANCEL_REASON_UNKNOWN;
  constructor() {
    super('No such cancel reason');
  }
}

/** The custom status is not one of the business's; a foreign or malformed id answers the same. */
export class CustomStatusUnknownError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CUSTOM_STATUS_UNKNOWN;
  constructor() {
    super('No such custom status');
  }
}

/** The business already has a cancel reason (or a custom status of that kind) with this name. */
export class NameTakenError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.NAME_TAKEN;
  constructor() {
    super('This name is already used');
  }
}

/** A request body or argument breaks its shared schema; names no value, so nothing sent is echoed. */
export class InvalidInputError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.INVALID_INPUT;
  constructor() {
    super('Some of the details are not valid');
  }
}

/** Two first saves of one business's order settings raced and this one lost; nothing was written. */
export class OrderSettingsConflictError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.SETTINGS_CONFLICT;
  constructor() {
    super('The order settings changed at the same time');
  }
}
