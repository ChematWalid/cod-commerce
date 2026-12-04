import { DomainError, MAX_TRUSTED_DEVICES, SPAM_ERROR_CODES } from '@cod/shared';

/** The request names a store where the caller holds no spam grant, another business's included (403). */
export class SpamStoreRefusedError extends DomainError {
  readonly code = SPAM_ERROR_CODES.STORE_FORBIDDEN;

  constructor() {
    super('The caller holds no spam grant on this store');
  }
}

/** The business already trusts {@link MAX_TRUSTED_DEVICES} devices (409); one must go before another comes. */
export class TrustedDevicesFullError extends DomainError {
  readonly code = SPAM_ERROR_CODES.TRUSTED_DEVICES_FULL;

  constructor() {
    super(`A business trusts at most ${String(MAX_TRUSTED_DEVICES)} devices`);
  }
}

/** A business-wide spam change needs the grant on every store of the business (D4506, 403). */
export class SpamBusinessRefusedError extends DomainError {
  readonly code = SPAM_ERROR_CODES.BUSINESS_FORBIDDEN;

  constructor() {
    super('A business-wide spam change needs the grant on every store');
  }
}

/**
 * A business-wide list already holds the entry (a block, trusted device or never-hold number): a unique index refused
 * the insert of a concurrent writer. The use case reads it as "nothing changed", so a repeat is idempotent.
 */
export class SpamEntryExistsError extends DomainError {
  readonly code = 'spam.entry-exists';

  constructor() {
    super('The spam list already holds this entry');
  }
}
