import { createHash } from 'node:crypto';
import { type PublicOrderDraft, type QuoteRequestInput, quoteRequestOfDraft } from '@cod/shared';

/** The quote hash of a token (D3409): the lowercase hex SHA-256, the key of every claim, lock and cache entry. */
export const quoteHashOf = (token: string): string => createHash('sha256').update(token, 'utf8').digest('hex');

/**
 * The engine request a draft stands for, built field by field as the storefront's cart quote builds it (D3303): always
 * the storefront channel and no add-ons, so the token's cart hash is checked against exactly the cart it signed and a
 * client can never claim staff-only offers (D3402).
 */
export function intakeQuoteRequestOf(draft: PublicOrderDraft): QuoteRequestInput {
  const body = quoteRequestOfDraft(draft);
  return {
    channel: 'storefront',
    lines: body.lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
    ...(body.destination === undefined ? {} : { destination: body.destination }),
    ...(body.phone === undefined ? {} : { phone: body.phone }),
    codes: [...(body.codes ?? [])],
    addons: [],
  };
}
