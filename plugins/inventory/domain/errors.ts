import { DomainError, INVENTORY_ERROR_CODES as C, type StockCountView } from '@cod/shared';
import type { Movement } from './movement-types';
import type { ShipmentState } from './open-shipment';

export class MovementNotAllowedError extends DomainError {
  readonly code = 'inventory.movement-not-allowed';

  constructor({ reason, bucket, direction, quantity }: Movement) {
    super(`A "${reason}" movement cannot be ${bucket} ${direction} ${String(quantity)}`);
  }
}

export class DamagedBelowZeroError extends DomainError {
  readonly code = C.NOT_ENOUGH_DAMAGED;

  constructor(damaged: number, change: number) {
    super(`${String(damaged)} damaged units cannot change by ${String(change)}`);
  }
}

export class StockItemNotFoundError extends DomainError {
  readonly code = C.ITEM_NOT_FOUND;

  constructor() {
    super('The variant has no inventory in this store');
  }
}

export class StockEntryNotFoundError extends DomainError {
  readonly code = C.ENTRY_NOT_FOUND;

  constructor() {
    super('The store has no stock entry of this id that can be corrected');
  }
}

export class MovementPlaceRequiredError extends Error {
  constructor() {
    super('Units that change the shelf total name their location');
    this.name = 'MovementPlaceRequiredError';
  }
}

export class StockTransactionRequiredError extends DomainError {
  readonly code = 'inventory.transaction-required';

  constructor() {
    super('A stock movement is recorded inside the transaction that holds the stock lock');
  }
}

export class SoldOnOtherTermsError extends DomainError {
  readonly code = 'inventory.sold-on-other-terms';

  constructor() {
    super('Units of this variant already left for the order at another buy price, or before it was counted');
  }
}

export class InventoryInputInvalidError extends DomainError {
  readonly code = C.INVALID_INPUT;

  constructor() {
    super('The request body is not valid');
  }
}

export class NotEnoughOnShelfError extends DomainError {
  readonly code = C.NOT_ENOUGH_ON_SHELF;

  constructor() {
    super('The shelf holds fewer units than are taken off');
  }
}

export class StockTotalTooLargeError extends DomainError {
  readonly code = C.TOTAL_TOO_LARGE;

  constructor() {
    super('The units would be more than can be counted');
  }
}

export class AlreadyPaidNotReceivedError extends DomainError {
  readonly code = C.ALREADY_PAID_NOT_RECEIVED;

  constructor() {
    super('Only received goods can be already paid for');
  }
}

export class IdempotencyKeyRequiredError extends DomainError {
  readonly code = C.IDEMPOTENCY_KEY_REQUIRED;

  constructor() {
    super('The request names no idempotency key');
  }
}

export class IdempotencyKeyReusedError extends DomainError {
  readonly code = C.IDEMPOTENCY_KEY_REUSED;

  constructor() {
    super('The idempotency key belongs to another request');
  }
}

function codeOfShipment({ isBeingSent, isWaitingItsTurn, isInDoubt }: ShipmentState): string {
  if (isBeingSent) return C.ORDER_BEING_SENT;
  if (isWaitingItsTurn) return C.ORDER_WAITING;
  return isInDoubt ? C.ORDER_IN_DOUBT : C.SHIPMENT_UNFINISHED;
}

export class ShipmentOpenError extends DomainError {
  readonly code: string;

  constructor(readonly shipment: ShipmentState) {
    super('An order of the variant has a shipment nobody has answered for');
    this.code = codeOfShipment(shipment);
  }
}

export const unfinishedShipment = (orderNumber: string | null): ShipmentOpenError =>
  new ShipmentOpenError({ orderNumber, isBeingSent: false, isWaitingItsTurn: false, isInDoubt: false });

export type CountRefusal = 'unanswered' | 'changed';

const CODE_OF_COUNT: Readonly<Record<CountRefusal, string>> = {
  unanswered: C.COUNT_UNANSWERED,
  changed: C.COUNT_CHANGED,
};

export class CountRefusedError extends DomainError {
  readonly code: string;

  constructor(
    readonly refusal: CountRefusal,
    readonly count?: StockCountView,
  ) {
    super(`A count is refused: ${refusal}`);
    this.code = CODE_OF_COUNT[refusal];
  }
}

export class StoreStockForbiddenError extends DomainError {
  readonly code = C.STORE_STOCK_FORBIDDEN;

  constructor() {
    super('A named store is none whose stock the member may see');
  }
}

export class EveryStoreNeededError extends DomainError {
  readonly code = C.EVERY_STORE_NEEDED;

  constructor() {
    super('Totals of the whole business need the stock of every store');
  }
}

export class SheetNotFoundError extends DomainError {
  readonly code = C.SHEET_NOT_FOUND;

  constructor() {
    super('No uploaded stock sheet of the store has this id');
  }
}

export class SheetUnreadableError extends DomainError {
  readonly code = C.SHEET_UNREADABLE;

  constructor() {
    super('The uploaded file is no readable spreadsheet of its format');
  }
}

export class SheetTooLargeError extends DomainError {
  readonly code = C.SHEET_TOO_LARGE;

  constructor() {
    super('The uploaded file is too large');
  }
}

export class SheetTooLongError extends DomainError {
  readonly code = C.SHEET_TOO_LONG;

  constructor() {
    super('The sheet holds more rows than one import takes');
  }
}

export class SheetHeaderMissingError extends DomainError {
  readonly code = C.SHEET_HEADER_MISSING;

  constructor() {
    super('No row names the quantity and what it is of, each once');
  }
}

export class SheetChangedError extends DomainError {
  readonly code = C.SHEET_CHANGED;

  constructor() {
    super('The uploaded file is not the one that was previewed');
  }
}

export class SheetPriceForbiddenError extends DomainError {
  readonly code = C.SHEET_PRICE_FORBIDDEN;

  constructor() {
    super('The sheet has purchase prices the member may not see or change');
  }
}

export class SheetLowLevelForbiddenError extends DomainError {
  readonly code = C.SHEET_LOW_LEVEL_FORBIDDEN;

  constructor() {
    super('The sheet changes low-stock levels the member may not change');
  }
}

export class SheetLocationMissingError extends DomainError {
  readonly code = C.SHEET_LOCATION_MISSING;

  constructor() {
    super('A sheet of a store with several locations names the location of each row');
  }
}

export class SheetLocationForbiddenError extends DomainError {
  readonly code = C.SHEET_LOCATION_FORBIDDEN;

  constructor() {
    super('The sheet names locations the member may not see');
  }
}

export class MissingUnitsNotFoundError extends DomainError {
  readonly code = C.MISSING_NOT_FOUND;

  constructor() {
    super('No return of the store that was not undone has these units');
  }
}

export class MissingUnitsChangedError extends DomainError {
  readonly code = C.MISSING_CHANGED;

  constructor() {
    super('Another number of units is open than the member saw');
  }
}

export class MissingParcelLostError extends DomainError {
  readonly code = C.MISSING_PARCEL_LOST;

  constructor() {
    super('Units of a lost parcel are found by correcting how it ended');
  }
}

export class OrderCostsNotFoundError extends DomainError {
  readonly code = C.ORDER_COSTS_NOT_FOUND;

  constructor() {
    super('No order of the store sold this variant');
  }
}

export class OrderCostsChangedError extends DomainError {
  readonly code = C.ORDER_COSTS_CHANGED;

  constructor() {
    super('Another number of orders has no buy price than the member saw');
  }
}

export class StockConflictError extends DomainError {
  readonly code = C.CONFLICT;

  constructor() {
    super('Another change of the same stock came first');
  }
}

export interface PackedProduct {
  readonly productId: string;
  readonly name: string;
}

export class PackNotCountedError extends DomainError {
  readonly code = C.PACK_NOT_COUNTED;

  constructor(readonly products: readonly PackedProduct[]) {
    super('A pack has no stock of its own');
  }
}
