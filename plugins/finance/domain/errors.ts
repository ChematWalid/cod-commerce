import { type CarrierHeldView, DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';

export abstract class DetailedError extends DomainError {
  abstract readonly details: Readonly<Record<string, unknown>>;
}

export class FinanceInputInvalidError extends DomainError {
  readonly code = C.INVALID_INPUT;

  constructor() {
    super('The request is not one the finance routes take');
  }
}

export class InvalidAmountError extends DomainError {
  readonly code = C.INVALID_AMOUNT;

  constructor() {
    super('An amount is a whole number other than 0');
  }
}

export class CurrencyMismatchError extends DomainError {
  readonly code = C.CURRENCY_MISMATCH;

  constructor() {
    super("The entry is not in the wallet's currency");
  }
}

export class WalletNotFoundError extends DomainError {
  readonly code = C.WALLET_NOT_FOUND;

  constructor() {
    super('The business has no such wallet');
  }
}

export class WalletArchivedError extends DetailedError {
  readonly code = C.WALLET_ARCHIVED;
  readonly details: { readonly wallet: { readonly id: string; readonly name?: string | null } };

  constructor(wallet: WalletArchivedError['details']['wallet']) {
    super('An archived wallet takes no entry');
    this.details = { wallet };
  }
}

export class BalanceChangedError extends DetailedError {
  readonly code = C.BALANCE_CHANGED;
  readonly details: { readonly wallet: { readonly id: string; readonly balance: string } };

  constructor(wallet: BalanceChangedError['details']['wallet']) {
    super('The balance of the wallet is not the one staff saw');
    this.details = { wallet };
  }
}

export class SameWalletError extends DomainError {
  readonly code = C.SAME_WALLET;

  constructor() {
    super('Money moves between two different wallets');
  }
}

export class WalletIsDefaultError extends DomainError {
  readonly code = C.WALLET_IS_DEFAULT;

  constructor() {
    super('The default wallet is never archived');
  }
}

export class WalletNotEmptyError extends DomainError {
  readonly code = C.WALLET_NOT_EMPTY;

  constructor() {
    super('A wallet is archived at balance 0 only');
  }
}

export class WalletInUseError extends DomainError {
  readonly code = C.WALLET_IN_USE;

  constructor() {
    super('Something unfinished still counts on the wallet');
  }
}

export class FinanceConflictError extends DomainError {
  readonly code = C.CONFLICT;

  constructor() {
    super('Another change held the same rows');
  }
}

export class IdempotencyKeyReusedError extends DomainError {
  readonly code = C.IDEMPOTENCY_KEY_REUSED;

  constructor() {
    super('The idempotency key belongs to another request');
  }
}

export class CarrierNotFoundError extends DomainError {
  readonly code = C.CARRIER_NOT_FOUND;

  constructor() {
    super('The business has no such carrier account');
  }
}

export class ChargeNotFoundError extends DomainError {
  readonly code = C.CHARGE_NOT_FOUND;

  constructor() {
    super('The carrier account has no such charge entry');
  }
}

export class ChargeAboveOpenError extends DomainError {
  readonly code = C.CHARGE_ABOVE_OPEN;

  constructor() {
    super('A payment is at most what is open');
  }
}

export class ChargeNotAPaymentError extends DomainError {
  readonly code = C.CHARGE_NOT_A_PAYMENT;

  constructor() {
    super('Only a payment of charges is undone');
  }
}

export class ChargeAlreadyUndoneError extends DomainError {
  readonly code = C.CHARGE_ALREADY_UNDONE;

  constructor() {
    super('A payment of charges is undone once');
  }
}

export class ChargeNotAFeeError extends DomainError {
  readonly code = C.CHARGE_NOT_A_FEE;

  constructor() {
    super('Only a return fee or a payout owed back is corrected');
  }
}

export class HeldChangedError extends DetailedError {
  readonly code = C.HELD_CHANGED;
  readonly details: { readonly held: CarrierHeldView };

  constructor(held: CarrierHeldView) {
    super('What the carrier holds or is owed changed since it was read');
    this.details = { held };
  }
}

interface NamedOrder {
  readonly id: string;
  readonly orderNumber: string | null;
}

export class ParcelEndUnknownError extends DetailedError {
  readonly code = C.PARCEL_END_UNKNOWN;
  readonly details: { readonly orders: readonly NamedOrder[] };

  constructor(orders: readonly NamedOrder[]) {
    super(`It is not known how the parcels of ${String(orders.length)} orders ended`);
    this.details = { orders: orders.map(({ id, orderNumber }) => ({ id, orderNumber })) };
  }
}

export class HeldOrderWithoutEndError extends DomainError {
  readonly code = 'finance.held-order-without-end';

  constructor(codOrderId: string) {
    super(`The end of order ${codOrderId} was found, but its locked row has none`);
  }
}

export class ChargesOutOfRangeError extends DomainError {
  readonly code = C.CHARGES_OUT_OF_RANGE;

  constructor() {
    super('A payout settles charges that are open, at most the cash it covers');
  }
}

export class DifferenceUnexplainedError extends DomainError {
  readonly code = C.DIFFERENCE_UNEXPLAINED;

  constructor() {
    super('The lines of a difference add up to it, each with its own sign and once');
  }
}

export class NothingToCollectError extends DomainError {
  readonly code = C.NOTHING_TO_COLLECT;

  constructor() {
    super('A payout covers an order, settles a charge or brings money');
  }
}

export class CollectionNotFoundError extends DomainError {
  readonly code = C.COLLECTION_NOT_FOUND;

  constructor() {
    super('The business has no such payout');
  }
}

export class CollectionAlreadyUndoneError extends DomainError {
  readonly code = C.COLLECTION_ALREADY_UNDONE;

  constructor() {
    super('A payout is undone once');
  }
}

export class FinanceTransactionRequiredError extends DomainError {
  readonly code = 'finance.transaction-required';

  constructor() {
    super('A key and a ledger entry are written inside the transaction of what they record');
  }
}

export class FinanceKeyMissingError extends DomainError {
  readonly code = 'finance.key-missing';

  constructor() {
    super('A key that was just claimed cannot be read');
  }
}

export class FinanceKeyNotOpenError extends DomainError {
  readonly code = 'finance.key-not-open';

  constructor() {
    super('A result is written once, on a key that was claimed');
  }
}

export class LedgerWalletMissingError extends DomainError {
  readonly code = 'finance.ledger-wallet-missing';

  constructor() {
    super('The ledger holds money of a wallet that is not among those read');
  }
}

export class LedgerGroupMissingError extends DomainError {
  readonly code = 'finance.ledger-group-missing';

  constructor() {
    super('The ledger holds no entry of a payment that was recorded');
  }
}

export class StockPurchaseNotPostedError extends DomainError {
  readonly code = 'finance.stock-purchase-not-posted';

  constructor() {
    super('The purchase a correction names is not in the ledger yet');
  }
}

export class StockItemNotFoundError extends DomainError {
  readonly code = 'finance.item-not-found';

  constructor() {
    super('The business has no such item in this store');
  }
}

export class FinanceSettingsMissingError extends DomainError {
  readonly code = 'finance.settings-missing';

  constructor() {
    super('Settings that were just saved cannot be read');
  }
}

export class FinanceResultMissingError extends DomainError {
  readonly code = 'finance.result-missing';

  constructor() {
    super('A repeated request finds no result of the first');
  }
}
