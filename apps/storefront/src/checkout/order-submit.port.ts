import type { PublicOrderAccepted, PublicOrderDraftInput, PublicQuote } from '@cod/shared';

/**
 * The answer to an order draft: accepted; a token that went stale, with the server's fresh quote of the same cart
 * (D3315); a refusal of the draft itself; or a failure (network, server error, unreadable answer).
 */
export type OrderPostAnswer =
  | { readonly kind: 'accepted'; readonly accepted: PublicOrderAccepted }
  | { readonly kind: 'mismatch'; readonly quote: PublicQuote }
  | { readonly kind: 'refused' }
  | { readonly kind: 'failed' };

/** Where the form sends an order draft (D3309): the same-origin relay in the browser, a fake in tests. */
export interface OrderSubmitPort {
  post(draft: PublicOrderDraftInput): Promise<OrderPostAnswer>;
}
