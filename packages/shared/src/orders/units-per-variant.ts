import type { SentCartLine } from '../pricing/pack-contents';

export interface VariantQuantity {
  readonly variantId: string;
  readonly quantity: number;
}

/** The units an order's lines, or an edit's changes to them, take of each variant: every stock question asks here. */
export function unitsPerVariant(lines: readonly VariantQuantity[]): ReadonlyMap<string, number> {
  const units = new Map<string, number>();
  for (const { variantId, quantity } of lines) units.set(variantId, (units.get(variantId) ?? 0) + quantity);
  return new Map([...units].filter(([, quantity]) => quantity > 0));
}

/** The units a cart takes from stock: of each line's own variant, and of each product in every pack of a line. */
export const unitsTakenBy = (lines: readonly SentCartLine[]): VariantQuantity[] =>
  [
    ...unitsPerVariant(
      lines.flatMap(({ variantId, quantity, contents }) => [
        { variantId, quantity },
        ...(contents ?? []).map((packed) => ({ variantId: packed.variantId, quantity: packed.quantity * quantity })),
      ]),
    ),
  ].map(([variantId, quantity]) => ({ variantId, quantity }));
