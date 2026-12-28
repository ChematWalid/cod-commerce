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
