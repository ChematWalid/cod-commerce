export interface OrderUnits {
  readonly lines: readonly { readonly productVariantId: string | number; readonly quantity: number }[];
}

/** The units an order holds, ships or brings back, per variant id. */
export function stockUnitsOf({ lines }: OrderUnits): ReadonlyMap<string, number> {
  const units = new Map<string, number>();
  for (const { productVariantId, quantity } of lines) {
    const variantId = String(productVariantId);
    if (quantity > 0) units.set(variantId, (units.get(variantId) ?? 0) + quantity);
  }
  return units;
}
