import { DomainError, INVENTORY_ERROR_CODES as C } from '@cod/shared';

export class LocationNotFoundError extends DomainError {
  readonly code = C.LOCATION_NOT_FOUND;

  constructor() {
    super('The store has no such location');
  }
}

export class LocationClosedError extends DomainError {
  readonly code = C.LOCATION_CLOSED;

  constructor() {
    super('A closed location holds no units');
  }
}

export class LocationCannotBeDefaultError extends DomainError {
  readonly code = C.LOCATION_CANNOT_BE_DEFAULT;

  constructor() {
    super('The default location is open and parcels leave from it');
  }
}

export class LocationIsDefaultError extends DomainError {
  readonly code = C.LOCATION_IS_DEFAULT;

  constructor() {
    super('The default location stays open and shipping until another is the default');
  }
}

export class LocationHoldsRestError extends DomainError {
  readonly code = C.LOCATION_HOLDS_REST;

  constructor() {
    super('The location that holds the rest is never closed');
  }
}

export class LocationHoldsStockError extends DomainError {
  readonly code = C.LOCATION_HOLDS_STOCK;

  constructor() {
    super('A location with units cannot be closed');
  }
}

export class LocationIsSendingError extends DomainError {
  readonly code = C.LOCATION_IS_SENDING;

  constructor() {
    super('A location a parcel is being sent from cannot be closed');
  }
}

export class LocationAwaitsAnswerError extends DomainError {
  readonly code = C.LOCATION_AWAITS_ANSWER;

  constructor(readonly orderNumber: string | null) {
    super('A location with a parcel nobody has answered for cannot be closed');
  }
}

export class TooManyLocationsError extends DomainError {
  readonly code = C.TOO_MANY_LOCATIONS;

  constructor() {
    super('The store has as many locations as it can have');
  }
}
