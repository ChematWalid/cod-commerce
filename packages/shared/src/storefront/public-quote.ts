import type { Quote, RejectedCode, SkippedOffer } from '../pricing/quote';
import type { CodeRejectReason } from '../pricing/reasons';
import {
  PRIVATE_CODE_REJECT_REASONS,
  PRIVATE_SKIP_REASONS,
  type PublicCodeRejectReason,
  type PublicQuote,
} from './checkout';

/** The reason a public quote gives instead of a private code refusal (D3313). */
const GENERAL_CODE_REASON: PublicCodeRejectReason = 'not_eligible';

type PublicSkip = PublicQuote['skipped'][number];

const PRIVATE_SKIPS: ReadonlySet<string> = new Set<string>(PRIVATE_SKIP_REASONS);
const PRIVATE_CODE_REASONS: ReadonlySet<string> = new Set<string>(PRIVATE_CODE_REJECT_REASONS);

const isPublicSkip = (skip: SkippedOffer): skip is PublicSkip => !PRIVATE_SKIPS.has(skip.reason);
const isPublicCodeReason = (reason: CodeRejectReason): reason is PublicCodeRejectReason =>
  !PRIVATE_CODE_REASONS.has(reason);

/** A code refusal as the public may read it: a per-buyer reason reads like any other ineligible buyer's. */
function publicCodeRefusal({ code, reason }: RejectedCode): PublicQuote['rejectedCodes'][number] {
  return { code, reason: isPublicCodeReason(reason) ? reason : GENERAL_CODE_REASON };
}

/**
 * The cart quote a buyer may read (D3313): `quote` without the skipped offers whose reason would tell a public caller
 * which staff-only offers exist or which buyer offers need a phone (`channel`, `audience`, `per_buyer_limit`), and
 * with per-buyer code refusals read as `not_eligible`. Every money field, the lines and the token are unchanged, so
 * the total shown is still the total the token signs. Shared, so the storefront API and order intake project alike
 * without importing each other (P3.S4). Labels alone cannot hide a phone's order history, since the
 * price would still show it: the quote is priced without that history (D3317).
 */
export function toPublicQuote(quote: Quote): PublicQuote {
  return {
    ...quote,
    skipped: quote.skipped.filter(isPublicSkip),
    rejectedCodes: quote.rejectedCodes.map(publicCodeRefusal),
  };
}
