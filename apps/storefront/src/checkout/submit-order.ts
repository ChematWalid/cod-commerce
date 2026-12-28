import type { PublicQuote, StorefrontCartQuoteBodyInput } from '@cod/shared';
import { type FormState, isFormComplete } from './form-state';
import type { LastOrder } from './last-order';
import type { LiveQuoteSnapshot, QuoteAnswer } from './live-quote';
import { buildOrderDraft, type DraftMeta } from './order-draft';
import type { OrderPostAnswer, OrderSubmitPort } from './order-submit.port';
import { buildCartQuoteBody, type QuoteLine } from './quote-request';
import { isHeldQuoteFresh } from './token-freshness';

/** What submit calls: a cart quote, the order port, a Turnstile token for one post, and the device clock. */
export interface SubmitDeps {
  requote(body: StorefrontCartQuoteBodyInput): Promise<QuoteAnswer>;
  readonly post: OrderSubmitPort['post'];
  /** A token for this post only, or `undefined` when none came in time (D3413, D3441 (6)). */
  turnstileToken(): Promise<string | undefined>;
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

/**
 * Why an order was not placed: the form or the server refused it, a line can't be ordered now, the total moved, the
 * token was already spent on an order (a new quote is shown to confirm again), too many tries, or a call failed.
 */
export type SubmitFailure = 'invalid' | 'unavailable' | 'total_changed' | 'quote_used' | 'throttled' | 'failed';

export type SubmitResult =
  | { readonly ok: true; readonly order: LastOrder }
  | { readonly ok: false; readonly reason: 'throttled'; readonly retryAfterSeconds: number | null }
  | { readonly ok: false; readonly reason: Exclude<SubmitFailure, 'throttled'>; readonly fresh?: FreshQuote };

type MismatchAnswer = Extract<OrderPostAnswer, { kind: 'mismatch' }>;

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

/** A new quote of the spent token's cart, for the buyer to confirm again; a failed quote is a failed submit. */
async function renewedQuote(deps: SubmitDeps, fresh: FreshQuote): Promise<SubmitResult> {
  const answer = await deps.requote(fresh.body);
  if (!answer.ok) return { ok: false, reason: 'failed' };
  return {
    ok: false,
    reason: 'quote_used',
    fresh: { body: fresh.body, quote: answer.quote, serverDate: answer.serverDate },
  };
}

/**
 * The 409 quote for the form to hold. Its token prices the buyer's history, which a public re-quote cannot reproduce,
 * so a 409 without a readable `Date` is timed from its arrival on the device clock instead of being held as stale: a
 * stale hold would re-quote at the new-buyer price, differ, and loop (D3451).
 */
function mismatchQuote(deps: SubmitDeps, answer: MismatchAnswer, body: FreshQuote['body']): FreshQuote {
  return { body, quote: answer.quote, serverDate: answer.serverDate ?? new Date(deps.now()).toUTCString() };
}

const changedQuote = (fresh: FreshQuote): SubmitResult => ({
  ok: false,
  reason: fresh.quote.available ? 'total_changed' : 'unavailable',
  fresh,
});

/** The result of the server's answer to a draft built from `fresh`. */
async function resultOf(deps: SubmitDeps, answer: OrderPostAnswer, fresh: FreshQuote): Promise<SubmitResult> {
  switch (answer.kind) {
    case 'accepted': {
      const { track, total } = answer.accepted;
      return { ok: true, order: { status: 'placed', number: track, total, currency: fresh.quote.currency } };
    }
    case 'spooled':
      return { ok: true, order: { status: 'received' } };
    case 'mismatch':
      return changedQuote(mismatchQuote(deps, answer, fresh.body));
    case 'quote_used':
      return await renewedQuote(deps, fresh);
    case 'throttled':
      return { ok: false, reason: 'throttled', retryAfterSeconds: answer.retryAfterSeconds };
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
 * request of the quote whose token it carries, with a Turnstile token taken for this post alone (D3441 (6)). A spent
 * quote token is re-quoted and shown for the buyer to confirm again, never re-posted on its own.
 */
export async function submitOrder(deps: SubmitDeps, input: SubmitInput): Promise<SubmitResult> {
  const { state, held } = input;
  const body = buildCartQuoteBody(state.values, input.lines, input.codes);
  if (body === null || !isFormComplete(state)) return { ok: false, reason: 'invalid' };
  const current = await quoteToPost(deps, body, held);
  if (current === null) return { ok: false, reason: 'failed' };
  const { fresh } = current;
  if (!fresh.quote.available || (current.requoted && fresh.quote.total !== input.shownTotal))
    return changedQuote(fresh);
  if (fresh.quote.quoteToken === null) return { ok: false, reason: 'invalid', fresh };
  const turnstileToken = await deps.turnstileToken();
  const meta = turnstileToken === undefined ? input.meta : { ...input.meta, turnstileToken };
  const draft = buildOrderDraft(state.values, body, fresh.quote, meta);
  if (draft === null) return { ok: false, reason: 'invalid', fresh };
  return await resultOf(deps, await deps.post(draft), fresh);
}
