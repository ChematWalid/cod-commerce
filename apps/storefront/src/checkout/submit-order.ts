import type { PublicOrderAccepted, PublicQuote, StorefrontCartQuoteBodyInput } from '@cod/shared';
import { type FormState, isFormComplete } from './form-state';
import type { LiveQuoteSnapshot, QuoteAnswer } from './live-quote';
import { buildOrderDraft, type DraftMeta } from './order-draft';
import type { OrderPostAnswer, OrderSubmitPort } from './order-submit.port';
import { buildCartQuoteBody, type QuoteLine } from './quote-request';
import { isHeldQuoteFresh } from './token-freshness';

/** What submit calls: a cart quote, the order port, and the device clock. */
export interface SubmitDeps {
  requote(body: StorefrontCartQuoteBodyInput): Promise<QuoteAnswer>;
  readonly post: OrderSubmitPort['post'];
  now(): number;
}

/** What the buyer submits: the form, the lines and codes, the quote held, and the total the summary shows. */
export interface SubmitInput {
  readonly state: FormState;
  readonly lines: readonly QuoteLine[];
  readonly codes: readonly string[];
  readonly held: LiveQuoteSnapshot;
  readonly shownTotal: number | null;
  readonly meta: DraftMeta;
}

/** A quote submit obtained, with the request it answered, for the form to hold and show instead of its own. */
export interface FreshQuote {
  readonly body: StorefrontCartQuoteBodyInput;
  readonly quote: PublicQuote;
  readonly serverDate: string | null;
}

/** Why an order was not placed: the form or the server refused it, the total moved, or a call failed. */
export type SubmitFailure = 'invalid' | 'total_changed' | 'failed';

export type SubmitResult =
  | { readonly ok: true; readonly accepted: PublicOrderAccepted; readonly quote: PublicQuote }
  | { readonly ok: false; readonly reason: SubmitFailure; readonly fresh?: FreshQuote };

const sameBody = (a: StorefrontCartQuoteBodyInput | null, b: StorefrontCartQuoteBodyInput): boolean =>
  a !== null && JSON.stringify(a) === JSON.stringify(b);

/** The held quote when it answered `body` and its token is fresh, else a new quote of `body` (D3315). */
async function quoteToPost(
  deps: SubmitDeps,
  body: StorefrontCartQuoteBodyInput,
  held: LiveQuoteSnapshot,
): Promise<{ fresh: FreshQuote; requoted: boolean } | null> {
  if (held.quote !== null && sameBody(held.body, body) && isHeldQuoteFresh(held, deps.now())) {
    return { fresh: { body, quote: held.quote, serverDate: held.serverDate }, requoted: false };
  }
  const answer = await deps.requote(body);
  if (!answer.ok) return null;
  return { fresh: { body, quote: answer.quote, serverDate: answer.serverDate }, requoted: true };
}

/** The result of the server's answer to a draft built from `fresh`. */
function resultOf(answer: OrderPostAnswer, fresh: FreshQuote): SubmitResult {
  switch (answer.kind) {
    case 'accepted':
      return { ok: true, accepted: answer.accepted, quote: fresh.quote };
    case 'mismatch':
      return { ok: false, reason: 'total_changed', fresh: { body: fresh.body, quote: answer.quote, serverDate: null } };
    case 'refused':
      return { ok: false, reason: 'invalid' };
    case 'failed':
      return { ok: false, reason: 'failed' };
  }
}

/**
 * Places the order (D3315). It re-quotes silently when the form no longer matches the held quote's request (a phone
 * typed or a commune changed since) or the token is near expiry on the server clock, and stops with `total_changed`
 * and the new quote when the total differs from the one shown, as on a server 409. The draft is built from the exact
 * request of the quote whose token it carries.
 */
export async function submitOrder(deps: SubmitDeps, input: SubmitInput): Promise<SubmitResult> {
  const { state, held } = input;
  const body = buildCartQuoteBody(state.values, input.lines, input.codes);
  if (body === null || !isFormComplete(state)) return { ok: false, reason: 'invalid' };
  const current = await quoteToPost(deps, body, held);
  if (current === null) return { ok: false, reason: 'failed' };
  const { fresh } = current;
  if (current.requoted && fresh.quote.total !== input.shownTotal) {
    return { ok: false, reason: 'total_changed', fresh };
  }
  const draft = buildOrderDraft(state.values, body, fresh.quote, input.meta);
  if (draft === null) return { ok: false, reason: 'invalid', fresh };
  return resultOf(await deps.post(draft), fresh);
}
