import { formatOrderNumber, normalizeBuyerPhone, searchQueryTokens } from '@cod/shared';

/**
 * What the merchant typed in the order list search (D4205): an order number (`#` then digits) or a buyer phone in any
 * spelling, each matched exactly; anything else is words matched by trigram against `searchText`.
 */
export type CodOrderSearch =
  | { readonly kind: 'orderNumber'; readonly orderNumber: string }
  | { readonly kind: 'phone'; readonly phoneE164: string }
  | { readonly kind: 'words'; readonly words: readonly string[] };

/** `#12`, `# 12`: a number with its hash, read whole. */
const ORDER_NUMBER_TYPED = /^#\s*(\d+)$/u;

/** The search `q` names, or `undefined` when nothing searchable is left of it. */
export function orderSearchOf(q: string): CodOrderSearch | undefined {
  const number = ORDER_NUMBER_TYPED.exec(q.trim())?.[1];
  if (number !== undefined) return { kind: 'orderNumber', orderNumber: formatOrderNumber(BigInt(number)) };
  const phone = normalizeBuyerPhone(q);
  if (phone.ok) return { kind: 'phone', phoneE164: phone.e164 };
  const words = searchQueryTokens(q);
  return words.length === 0 ? undefined : { kind: 'words', words };
}
