import { DomainError } from '../errors/domain-error';

/*
 * What an adapter throws. None takes a message or a cause, so a payload or a credential cannot reach a log through one.
 */

/** The carrier could not be reached or answered with a server error. It does not prove nothing was created. */
export class CarrierUnavailableError extends DomainError {
  readonly code = 'carriers.unavailable';

  constructor() {
    super('The carrier is unavailable');
  }
}

/** A request was sent and no usable answer came back: a timeout, an abort or a body that cannot be read. */
export class CarrierNoAnswerError extends DomainError {
  readonly code = 'carriers.no-answer';

  constructor() {
    super('The carrier did not answer');
  }
}

/** The carrier refused the credentials, so it did nothing. */
export class CarrierAuthError extends DomainError {
  readonly code = 'carriers.auth-failed';

  constructor() {
    super('The carrier refused the credentials');
  }
}

/** The carrier answered "too many requests" (HTTP 429), so it did nothing. */
export class CarrierRateLimitedError extends DomainError {
  readonly code = 'carriers.rate-limited';
  /** The carrier's `Retry-After`, or null when it sent none. */
  readonly retryAfterSeconds: number | null;

  // The storefront compiles this package with `erasableSyntaxOnly`, which refuses a parameter property.
  constructor(retryAfterSeconds: number | null) {
    super('The carrier is rate limiting requests');
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
