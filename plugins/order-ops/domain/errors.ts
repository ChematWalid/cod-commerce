import { type CodOrderState, DomainError, type LineProblem } from '@cod/shared';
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

/** No order of the caller's stores has this public id; another business's or store's answers the same (ADR 0002). */
export class OrderNotFoundError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_NOT_FOUND;
  constructor() {
    super('No such order');
  }
}

/** A set-status names no settable status: not `pending`, `confirmed`, `canceled`, nor an active custom order status. */
export class OrderStatusUnknownError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_STATUS_UNKNOWN;
  constructor() {
    super('This status cannot be set on an order');
  }
}

/** A pre-confirm check refused the confirm (D4105); `reason` is the check's, or the failed-check code. */
export class OrderConfirmBlockedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CONFIRM_BLOCKED;
  constructor(readonly reason: string) {
    super(`The confirm was refused: ${reason}`);
  }
}

/** The order carries no device id, so trusting its device means nothing. */
export class OrderDeviceMissingError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.DEVICE_MISSING;
  constructor() {
    super('This order has no device to trust');
  }
}

/** The action applies to a pending order only (mark as spam, D4114; the pre-confirm look-ahead, D4124). */
export class OrderNotPendingError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_NOT_PENDING;
  constructor() {
    super('This order is no longer pending');
  }
}

/** The order already holds the most comments it may (D4121); nothing was written. */
export class OrderCommentLimitReachedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.COMMENT_LIMIT_REACHED;
  constructor() {
    super('This order has reached its comment limit');
  }
}

/** The order has no live comment with this id; a deleted, another order's or another business's answers the same. */
export class OrderCommentNotFoundError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.COMMENT_NOT_FOUND;
  constructor() {
    super('No such comment');
  }
}

/**
 * The process hook refused the move: in `onTransitionStart` a restore of cancelled lines or a cancel while a fulfilment
 * holds the units, in the effects a restore at an offer limit or out of stock (D4968). `code` is the refusal code.
 */
export class OrderMoveRefusedError extends DomainError {
  constructor(readonly code: string) {
    super(`The order move was refused: ${code}`);
  }
}

/** The cancel answers for a parcel, which the caller may not do on the order's store (403). */
export class ParcelAnswerForbiddenError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.PARCEL_ANSWER_FORBIDDEN;
  constructor() {
    super('This member may not answer for parcels');
  }
}

/** A parcel the cancel says was never sent is not in doubt: answered meanwhile, found, or not the order's (409). */
export class ParcelAnswerOutdatedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.PARCEL_ANSWER_OUTDATED;
  constructor() {
    super('The parcel is no longer waiting for this answer');
  }
}

export class VendureMutationRefusedError extends DomainError {
  constructor(readonly code: string) {
    super(`Vendure's own mutation was refused: ${code}`);
  }
}

/**
 * A merchant's order (a duplicate, D4110) could not be placed; nothing was written. `code` is
 * `ORDER_OUT_OF_STOCK`, `DELIVERY_UNAVAILABLE`, `ORDER_CHANGED`, `STORE_UNAVAILABLE` or `INVALID_INPUT` (D4123), or for a
 * create placed at another total than the agent saw, `ORDER_TOTAL_CHANGED` (D4301).
 */
export class OrderPlacementRefusedError extends DomainError {
  constructor(
    readonly code: string,
    readonly lineProblems: readonly LineProblem[] = [],
  ) {
    super(`The order could not be placed: ${code}`);
  }
}

/** A dashboard create or duplicate came without a valid idempotency key (D4300); nothing was placed. */
export class IdempotencyKeyRequiredError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED;
  constructor() {
    super('A dashboard order needs an idempotency key');
  }
}

/** The idempotency key already placed an order for another body or target (D4300); nothing was placed. */
export class IdempotencyKeyReusedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.IDEMPOTENCY_KEY_REUSED;
  constructor() {
    super('This idempotency key was used for another order');
  }
}

/** The idempotency key is claimed but its order is not recorded: the first call is unfinished; retrying later answers. */
export class IdempotencyClaimUnfinishedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.IDEMPOTENCY_CLAIM_UNFINISHED;
  constructor() {
    super('The first request with this idempotency key has not finished');
  }
}

/** The export's filter finds more orders than one export writes (`ORDER_EXPORT_MAX_ROWS`); nothing was written. */
export class OrderExportTooManyRowsError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.EXPORT_TOO_MANY_ROWS;
  constructor() {
    super('This export finds too many orders');
  }
}

/** No export of the caller's whole stores has this id; another business's or store's answers the same (ADR 0002). */
export class OrderExportNotFoundError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.EXPORT_NOT_FOUND;
  constructor() {
    super('No such export');
  }
}

/** The orders list refused its query; `code` is `LIST_STORE_REFUSED`, `LIST_CURSOR_INVALID` or `LIST_FILTER_INVALID`. */
export class OrderListRefusedError extends DomainError {
  constructor(readonly code: string) {
    super(`The orders list refused the query: ${code}`);
  }
}

/** A cancelled exchange is never restored: another one may hold its credit and its goods by now (D5317, 409). */
export class ExchangeRestoreRefusedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.EXCHANGE_RESTORE_REFUSED;
  constructor() {
    super('A cancelled exchange cannot be restored');
  }
}
