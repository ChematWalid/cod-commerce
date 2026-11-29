import type { PublicOrderAccepted, PublicOrderDraftInput, PublicQuote } from '@cod/shared';

/**
 * The answer to an order draft: accepted (or held, with no number, D3411); received while the database was down, the
 * order to follow (D3424); a token that went stale, with the server's fresh quote of the same cart and the answer's
 * `Date`, `null` when unreadable (D3315, D3451); a token already spent on another order (D3409); too many tries, with
 * the wait the server asked for in seconds; a refusal of the draft itself; or a failure (network, server error,
 * unreadable answer).
 */
export type OrderPostAnswer =
  | { readonly kind: 'accepted'; readonly accepted: PublicOrderAccepted }
  | { readonly kind: 'spooled' }
  | { readonly kind: 'mismatch'; readonly quote: PublicQuote; readonly serverDate: string | null }
  | { readonly kind: 'quote_used' }
  | { readonly kind: 'throttled'; readonly retryAfterSeconds: number | null }
  | { readonly kind: 'refused' }
  | { readonly kind: 'failed' };

/** Where the form sends an order draft (D3309): the same-origin relay in the browser, a fake in tests. */
export interface OrderSubmitPort {
  post(draft: PublicOrderDraftInput): Promise<OrderPostAnswer>;
}
