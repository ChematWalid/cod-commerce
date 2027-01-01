import { unitsPerVariant } from '@cod/shared';

export interface OrderUnits {
  readonly lines: readonly { readonly productVariantId: string | number; readonly quantity: number }[];
}

/** The units an order holds, ships or brings back, per variant id. */
export function stockUnitsOf({ lines }: OrderUnits): ReadonlyMap<string, number> {
  return unitsPerVariant(
    lines.map(({ productVariantId, quantity }) => ({ variantId: String(productVariantId), quantity })),
  );
}
