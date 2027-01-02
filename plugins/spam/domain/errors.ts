import {
  DomainError,
  MAX_TRUSTED_DEVICES,
  SPAM_ERROR_CODES,
  SPAM_RULE_ISSUES,
  SPAM_RULE_LIMITS,
  type SpamRuleIssue,
} from '@cod/shared';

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

/** The store already holds the most rules `limits.json` allows (409, D4600). */
export class SpamRulesFullError extends DomainError {
  readonly code = SPAM_ERROR_CODES.RULES_FULL;

  constructor() {
    super('The store holds the most spam rules allowed');
  }
}

/** The store holds no such rule: another store's or business's rule reads the same (404). */
export class SpamRuleNotFoundError extends DomainError {
  readonly code = SPAM_ERROR_CODES.RULE_NOT_FOUND;

  constructor() {
    super('The store holds no such spam rule');
  }
}

export class SpamRuleOutdatedError extends DomainError {
  readonly code = SPAM_ERROR_CODES.RULE_OUTDATED;

  constructor() {
    super('The spam rule was changed since it was read');
  }
}

/** The store's rules together would hold more list characters than `maxListCharsBusiness` (400 on `conditions`, D4615). */
export class SpamRuleListsTooLargeError extends DomainError {
  readonly code = SPAM_ERROR_CODES.INVALID_INPUT;
  readonly issue: SpamRuleIssue = {
    code: SPAM_RULE_ISSUES.LISTS_TOO_LARGE,
    params: { max: SPAM_RULE_LIMITS.maxListCharsBusiness },
  };

  constructor() {
    super("The store's rules would hold too many list characters");
  }
}

/** A new rule order that is not every rule of the store exactly once (400 on `ids`). */
export class SpamRuleOrderError extends DomainError {
  readonly code = SPAM_ERROR_CODES.INVALID_INPUT;

  constructor() {
    super('A rule order must name every rule of the store once');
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
