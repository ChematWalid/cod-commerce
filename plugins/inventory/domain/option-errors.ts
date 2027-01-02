import { DomainError, INVENTORY_ERROR_CODES as C, type OptionPrices } from '@cod/shared';

export class OptionRemovedError extends DomainError {
  readonly code = C.OPTION_REMOVED;

  constructor() {
    super('Units are only taken off an option that was removed from its product');
  }
}

export class OptionNotCountedError extends DomainError {
  readonly code = C.OPTION_NOT_COUNTED;

  constructor() {
    super('The option the units move to is not counted');
  }
}

export class OptionPricesDifferError extends DomainError {
  readonly code: string;

  constructor(
    { from, to }: OptionPrices,
    readonly prices: OptionPrices | undefined,
  ) {
    super('The two options have another buy price, so the value of the stock would change');
    this.code = from === null || to === null ? C.OPTION_PRICE_MISSING : C.OPTION_PRICES_DIFFER;
  }
}
