import { DomainError, PRICING_ERROR_CODES, type PublishProblem } from '@cod/shared';

/** No offer with that id in the active store; a foreign or malformed id answers the same. */
export class OfferNotFoundError extends DomainError {
  readonly code = PRICING_ERROR_CODES.OFFER_NOT_FOUND;
  constructor() {
    super('No such offer');
  }
}

/** An offer, its targets or its kind configuration breaks a rule; the message never repeats the value. */
export class InvalidOfferConfigError extends DomainError {
  readonly code = PRICING_ERROR_CODES.INVALID_CONFIG;
  constructor() {
    super('Invalid offer configuration');
  }
}

/** A target has a role its offer's kind does not allow (D2501); the message never repeats the targets. */
export class InvalidOfferTargetsError extends DomainError {
  readonly code = PRICING_ERROR_CODES.INVALID_TARGETS;
  constructor() {
    super('This offer kind does not allow one of these targets');
  }
}

/**
 * A target names no variant or product of the offer's store (D2537): another store's or business's, deleted or
 * unknown. The message never repeats the ids.
 */
export class UnknownOfferTargetsError extends DomainError {
  readonly code = PRICING_ERROR_CODES.UNKNOWN_TARGETS;
  constructor() {
    super('One of these targets is not in this store');
  }
}

/** An `addon` target names a pack, as a product or by one of its variants (D6718). */
export class AddonPackUnsupportedError extends DomainError {
  readonly code = PRICING_ERROR_CODES.ADDON_PACK_UNSUPPORTED;
  constructor() {
    super('A pack cannot be an add-on yet');
  }
}

/** No calculator of the kind registry handles that kind (D2404). */
export class UnknownOfferKindError extends DomainError {
  readonly code = PRICING_ERROR_CODES.UNKNOWN_KIND;
  constructor() {
    super('Unknown offer kind');
  }
}

/** The store already has that code, on this offer or another (D2406). */
export class CodeTakenError extends DomainError {
  readonly code = PRICING_ERROR_CODES.CODE_TAKEN;
  constructor() {
    super('This code is already used in the store');
  }
}

/** Codes belong to offers activated by codes (D2449): none on an automatic offer, none left when one turns automatic. */
export class CodeMethodRequiredError extends DomainError {
  readonly code = PRICING_ERROR_CODES.CODE_METHOD_REQUIRED;
  constructor() {
    super('Only an offer activated by codes can have codes');
  }
}

/** The offer cannot move from its status to the asked one. */
export class InvalidOfferTransitionError extends DomainError {
  readonly code = PRICING_ERROR_CODES.INVALID_TRANSITION;
  constructor() {
    super('This status change is not allowed');
  }
}

/**
 * The offer is not complete enough to be live (D2510): it names what is missing (`title`, `targets`, `dates`), every
 * problem at once, and never repeats the input.
 */
export class OfferPublishInvalidError extends DomainError {
  readonly code = PRICING_ERROR_CODES.PUBLISH_INVALID;
  constructor(readonly problems: readonly PublishProblem[]) {
    super('This offer cannot be published yet');
  }
}

/** Only a draft can be deleted (D2521): a published offer is archived, so orders and stats keep its id. */
export class OfferNotDeletableError extends DomainError {
  readonly code = PRICING_ERROR_CODES.OFFER_NOT_DELETABLE;
  constructor() {
    super('Only a draft offer can be deleted; archive it instead');
  }
}

/** The offer changed since it was read (another edit or status change won); the caller reads it again. */
export class OfferConflictError extends DomainError {
  readonly code = PRICING_ERROR_CODES.OFFER_CONFLICT;
  constructor() {
    super('The offer changed since it was read');
  }
}

/** A quote total exceeds the money range (D2415). */
export class PricingTotalTooLargeError extends DomainError {
  readonly code = PRICING_ERROR_CODES.TOTAL_TOO_LARGE;
  constructor() {
    super('The order total is too large');
  }
}

/** A quote request breaks its schema (D2418, D2429); the message never repeats the input. */
export class InvalidQuoteRequestError extends DomainError {
  readonly code = PRICING_ERROR_CODES.INVALID_REQUEST;
  constructor() {
    super('Invalid quote request');
  }
}

/** The request context is not on the channel of the store it prices (D2408). */
export class NoActiveStoreError extends DomainError {
  readonly code = PRICING_ERROR_CODES.NO_ACTIVE_STORE;
  constructor() {
    super('No active store');
  }
}

/**
 * The server asked to sign a quote it could not redeem: `issuedAt` is not integer epoch seconds, the payload breaks
 * the token schema, or the token is longer than `MAX_QUOTE_TOKEN_LENGTH` (D2421). A server fault, never buyer input,
 * so it is not a domain error; the message never repeats a value.
 */
export class UnsignableQuoteError extends Error {
  constructor(reason: string) {
    super(`Cannot sign the quote: ${reason}`);
    this.name = 'UnsignableQuoteError';
  }
}

/**
 * A registered unit-price resolver answered a price outside whole DZD 0..`MONEY_MAX_DZD` or a bad weight (D2441). A
 * server fault, not a buyer's: the quote fails loudly rather than price a line wrongly. The message names the
 * resolver key and the variant id only.
 */
export class InvalidUnitPriceError extends Error {
  constructor(resolverKey: string, variantId: string) {
    super(`Unit price resolver "${resolverKey}" answered an invalid price for variant ${variantId}`);
    this.name = 'InvalidUnitPriceError';
  }
}

/** No order source is registered yet (D2508): orders arrive in P3.S4, so no add-on can be appended before. */
export class OrderAddonUnavailableError extends DomainError {
  readonly code = PRICING_ERROR_CODES.ORDER_ADDON_UNAVAILABLE;
  constructor() {
    super('Add-ons cannot be added to orders yet');
  }
}

/** No order with that id in the store (D2508); a foreign or malformed id answers the same. */
export class OrderNotFoundForAddonError extends DomainError {
  readonly code = PRICING_ERROR_CODES.ORDER_NOT_FOUND;
  constructor() {
    super('No such order');
  }
}

/** The order is past the statuses an add-on may still be appended in (D2508). */
export class OrderNotEditableError extends DomainError {
  readonly code = PRICING_ERROR_CODES.ORDER_NOT_EDITABLE;
  constructor() {
    super('This order can no longer take an add-on');
  }
}

/** The store offers no such thank-you add-on for this order (D2508); the message never repeats the ids. */
export class AddonNotOfferedError extends DomainError {
  readonly code = PRICING_ERROR_CODES.ADDON_NOT_OFFERED;
  constructor() {
    super('This add-on is not offered for this order');
  }
}
