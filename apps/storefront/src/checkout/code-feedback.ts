import { MAX_QUOTE_CODES, type PublicCodeRejectReason, type PublicQuote } from '@cod/shared';

/** What the quote said about one code the buyer typed. */
export type CodeFeedback =
  | { readonly code: string; readonly state: 'accepted' }
  | { readonly code: string; readonly state: 'rejected'; readonly reason: PublicCodeRejectReason };

/**
 * Whether the code the quote echoes is the one typed. The engine echoes codes trimmed and upper-cased (D2406); this
 * only pairs the echo with the typed text, the engine still decides what a code is worth.
 */
function sameCode(typed: string, echoed: string): boolean {
  return typed.trim().toUpperCase() === echoed.trim().toUpperCase();
}

function feedbackOf(code: string, quote: PublicQuote): CodeFeedback | null {
  const rejected = quote.rejectedCodes.find((entry) => sameCode(code, entry.code));
  if (rejected !== undefined) return { code, state: 'rejected', reason: rejected.reason };
  const applied = quote.applied.some((entry) => entry.code !== undefined && sameCode(code, entry.code));
  return applied ? { code, state: 'accepted' } : null;
}

/**
 * The feedback of each typed code, in order: rejected with the quote's public reason, or accepted when an applied
 * discount carries it. A code the quote does not mention yet (an answer still on its way) gets no feedback.
 */
export function codeFeedback(codes: readonly string[], quote: PublicQuote): CodeFeedback[] {
  return codes.flatMap((code) => feedbackOf(code, quote) ?? []);
}

/**
 * `codes` with `typed` added, trimmed: an empty text, a code already there (in any case) or a list at the quote's
 * limit leaves `codes` as is, so the body never fails the quote's own bounds.
 */
export function addCode(codes: readonly string[], typed: string): readonly string[] {
  const code = typed.trim();
  if (code === '' || codes.length >= MAX_QUOTE_CODES) return codes;
  if (codes.some((existing) => sameCode(existing, code))) return codes;
  return [...codes, code];
}
