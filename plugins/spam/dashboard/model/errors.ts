import { type HoldUnavailableReason, SPAM_ERROR_CODES } from '@cod/shared';

/**
 * A refusal of the spam REST API: its status and the stable `code` (and `reason`) of its body. `issues` is the body's
 * list of refusals of a rule draft (still unchecked: `ruleIssuesOf` reads it).
 */
export class SpamApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly reason: string | undefined,
    readonly issues?: unknown,
  ) {
    super(`The spam API answered ${String(status)}`);
    this.name = 'SpamApiError';
  }
}

/** Why "Not spam" could not place the order now; the hold stays (D4507). */
const UNAVAILABLE_MESSAGE_IDS: Readonly<Record<HoldUnavailableReason, string>> = {
  store_unavailable: 'spam.error-store-unavailable',
  cart_unavailable: 'spam.error-cart-unavailable',
  pack_changed: 'spam.error-pack-changed',
  too_many_units: 'spam.error-too-many-units',
  too_many_products: 'spam.error-too-many-products',
  delivery_unavailable: 'spam.error-delivery-unavailable',
  quote_changed: 'spam.error-quote-changed',
};

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [SPAM_ERROR_CODES.HOLD_ALREADY_HANDLED]: 'spam.error-already-handled',
  [SPAM_ERROR_CODES.HOLD_NOT_FOUND]: 'spam.error-not-found',
  [SPAM_ERROR_CODES.NOT_FOUND]: 'spam.error-not-found',
  [SPAM_ERROR_CODES.RULE_NOT_FOUND]: 'spam.error-rule-not-found',
  [SPAM_ERROR_CODES.RULE_OUTDATED]: 'spam.error-rule-outdated',
  [SPAM_ERROR_CODES.RULES_FULL]: 'spam.error-rules-full',
  [SPAM_ERROR_CODES.TRUSTED_DEVICES_FULL]: 'spam.error-trusted-full',
  [SPAM_ERROR_CODES.STORE_FORBIDDEN]: 'spam.error-forbidden',
  [SPAM_ERROR_CODES.BUSINESS_FORBIDDEN]: 'spam.error-business-forbidden',
  [SPAM_ERROR_CODES.INVALID_INPUT]: 'spam.error-invalid',
};

const isUnavailableReason = (reason: string | undefined): reason is HoldUnavailableReason =>
  reason !== undefined && reason in UNAVAILABLE_MESSAGE_IDS;

/** The message that says what went wrong and, where it can, what to do; any other failure reads as generic. */
export function errorMessageIdOf(error: unknown): string {
  if (!(error instanceof SpamApiError)) return 'spam.error-generic';
  if (error.code === SPAM_ERROR_CODES.HOLD_UNAVAILABLE && isUnavailableReason(error.reason)) {
    return UNAVAILABLE_MESSAGE_IDS[error.reason];
  }
  const byCode = error.code === undefined ? undefined : CODE_MESSAGE_IDS[error.code];
  if (byCode !== undefined) return byCode;
  return error.status === 403 ? 'spam.error-forbidden' : 'spam.error-generic';
}
