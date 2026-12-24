import { DomainError } from '../errors/domain-error';

/*
 * What an adapter throws. None takes a message or a cause, so a payload or a credential cannot reach a log through one.
 */

/** The carrier could not be reached or answered with a server error. It does not prove nothing was created. */
export class CarrierUnavailableError extends DomainError {
  readonly code = 'carriers.unavailable';
  /**
   * True when the carrier was only read from, so the parcel certainly was not made and may be asked for again. Never
   * true once a request that may have made one went out in the same call.
   */
  readonly notSent: boolean;

  constructor({ notSent = false }: { readonly notSent?: boolean } = {}) {
    super('The carrier is unavailable');
    this.notSent = notSent;
  }
}

/** A request was sent and no usable answer came back: a timeout, an abort or a body that cannot be read. */
export class CarrierNoAnswerError extends DomainError {
  readonly code = 'carriers.no-answer';

  constructor() {
    super('The carrier did not answer');
  }
}

/**
 * The carrier answered, and what it said cannot tell whether what was asked is so, such as a list too long to read
 * whole. For the caller it is {@link CarrierNoAnswerError}; it is no outage, so no breaker counts it.
 */
export class CarrierInconclusiveError extends CarrierNoAnswerError {}

/** The carrier answered with more than we read. What was asked may have been done. */
export class CarrierAnswerTooLargeError extends CarrierInconclusiveError {}

/** The carrier refused the credentials, so it did nothing. */
export class CarrierAuthError extends DomainError {
  readonly code = 'carriers.auth-failed';

  constructor() {
    super('The carrier refused the credentials');
  }
}

/** The carrier answered "too many requests" (HTTP 429), or we did not ask because it would; it did nothing. */
export class CarrierRateLimitedError extends DomainError {
  readonly code = 'carriers.rate-limited';
  /** The carrier's `Retry-After`, or null when it sent none. */
  readonly retryAfterSeconds: number | null;
  /**
   * True when our own pace, or a pause the carrier asked for before, stopped the request before it left, so no try is
   * used up. Never true once a request went out in the same call that may have made the parcel, or whose effect the
   * next run could not see.
   */
  readonly notSent: boolean;

  // The storefront compiles this package with `erasableSyntaxOnly`, which refuses a parameter property.
  constructor(retryAfterSeconds: number | null, { notSent = false }: { readonly notSent?: boolean } = {}) {
    super('The carrier is rate limiting requests');
    this.retryAfterSeconds = retryAfterSeconds;
    this.notSent = notSent;
  }
}
