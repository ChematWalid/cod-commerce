/** One line of an order as a duplicate reads it (#353): a cart, gift or add-on line; `kind` null on older rows. */
export interface CopiedLine {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
  readonly kind: 'cart' | 'gift' | 'addon' | null;
}

/** One cart line of a duplicate: what the buyer asked for, before any offer. */
export interface DuplicateItem {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
}

/**
 * The cart a duplicate starts from (D4110): the buyer's own lines, as the quote request had them. A gift line is a
 * part of its variant's line split off by a buy-x-get-y offer (D2504), so it folds back into that variant and the
 * offer splits it again if it still applies. An add-on line is not copied: it was that order's offer (D2506), and a
 * merchant's order is quoted with none. A line of an older row with no kind is read as a cart line. Variants keep their
 * first order.
 */
export function duplicateCartOf(lines: readonly CopiedLine[]): DuplicateItem[] {
  const items = new Map<string, DuplicateItem>();
  for (const line of lines) {
    if (line.kind === 'addon') continue;
    const held = items.get(line.variantId);
    items.set(line.variantId, {
      variantId: line.variantId,
      productId: held?.productId ?? line.productId,
      quantity: (held?.quantity ?? 0) + line.quantity,
    });
  }
  return [...items.values()];
}
