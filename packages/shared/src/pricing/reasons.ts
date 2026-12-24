/** Why an offer that matched the cart was not applied (D2417). */
export const SKIP_REASONS = [
  'no_tier_reached',
  'not_started',
  'ended',
  'audience',
  'channel',
  'wilaya',
  'delivery_method',
  'usage_limit',
  'per_buyer_limit',
  'min_not_met',
  'not_combinable',
] as const;

/** Why a submitted code gave no discount (D2417); the code is echoed normalised. */
export const CODE_REJECT_REASONS = [
  'not_found',
  'not_started',
  'ended',
  'inactive',
  'code_limit',
  'usage_limit',
  'per_buyer_limit',
  'not_eligible',
  'min_not_met',
  'no_matching_items',
  'not_combinable',
  'duplicate',
] as const;

/** Why a quote token failed verification; an unknown key id is a `bad_signature` (D2421). */
export const QUOTE_VERIFY_FAILURES = [
  'malformed',
  'bad_signature',
  'expired',
  'business_mismatch',
  'store_mismatch',
  'cart_mismatch',
] as const;

/**
 * Why a requested add-on was dropped from a quote (D2506): no such add-on offer here, its conditions not met, or its
 * variant refused by the store's variant gate. A dropped add-on never makes the quote unavailable.
 */
export const ADDON_REJECT_REASONS = ['not_offered', 'not_eligible', 'unavailable'] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];
export type CodeRejectReason = (typeof CODE_REJECT_REASONS)[number];
export type QuoteVerifyFailure = (typeof QUOTE_VERIFY_FAILURES)[number];
export type AddonRejectReason = (typeof ADDON_REJECT_REASONS)[number];

/**
 * The counter of quote token checks (#552), labels `surface` and `result` (`ok` or a {@link QUOTE_VERIFY_FAILURES}
 * value). Shared, so every surface that checks a token counts on the same series and the alerts read one name.
 */
export const QUOTE_TOKEN_VERIFICATIONS_METRIC = 'quote_token_verifications_total';
export const QUOTE_VERIFY_SURFACES = ['intake', 'requote'] as const;
export type QuoteVerifySurface = (typeof QUOTE_VERIFY_SURFACES)[number];
