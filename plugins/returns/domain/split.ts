import { type BulkProcessBody, type ProcessReturnBody, RETURN_ERROR_CODES, type ReturnLine } from '@cod/shared';
import { ReturnRefusalError } from './errors';
import type { ExpectedUnits } from './units';

/** Units of one variant that a return expects, over all the order's lines. */
type ExpectedVariant = Omit<ExpectedUnits, 'itemId' | 'componentId'>;

/** The units of a processed return, by where they went. */
export interface ReturnTotals {
  readonly restock: number;
  readonly damaged: number;
  readonly missing: number;
}

/** The expected units by variant, in order of appearance: a cart line and a gift line of one variant are one. */
function variantsOf(expected: readonly ExpectedVariant[]): ExpectedVariant[] {
  return [...new Set(expected.map(({ variantId }) => variantId))].map((variantId) => {
    const lines = expected.filter((line) => line.variantId === variantId);
    return {
      variantId,
      productId: lines.find(({ productId }) => productId !== null)?.productId ?? null,
      quantity: lines.reduce((sum, { quantity }) => sum + quantity, 0),
    };
  });
}

/**
 * Where every `expected` unit went, given what arrived of each variant and how much of it is damaged (D5302). For each
 * variant, restock + damaged + missing is what was expected.
 *
 * @throws {ReturnRefusalError} `QUANTITY_INVALID` when more arrived than was expected, more is damaged than arrived, a
 * product is not the order line's, or `products` does not name exactly the expected variants.
 */
export function splitOf(
  expected: readonly ExpectedVariant[],
  products: ProcessReturnBody['products'],
): readonly ReturnLine[] {
  const variants = variantsOf(expected);
  const lines = variants.flatMap(({ productId, variantId, quantity }): ReturnLine[] => {
    const named = products.find((product) => product.variantId === variantId);
    if (named === undefined || (named.productId ?? productId) !== productId) return [];
    const { totalQuantity: arrived, damageQuantity: damagedQty } = named;
    if (damagedQty > arrived || arrived > quantity) return [];
    return [{ productId, variantId, restockQty: arrived - damagedQty, damagedQty, missingQty: quantity - arrived }];
  });
  if (lines.length < variants.length || products.length !== variants.length) {
    throw new ReturnRefusalError(RETURN_ERROR_CODES.QUANTITY_INVALID);
  }
  return lines;
}

/** Every `expected` unit arrived and goes one way (D5306). */
export const wholeOf = (
  expected: readonly ExpectedVariant[],
  outcome: BulkProcessBody['outcome'],
): readonly ReturnLine[] =>
  variantsOf(expected).map(({ productId, variantId, quantity }) => ({
    productId,
    variantId,
    restockQty: outcome === 'restock' ? quantity : 0,
    damagedQty: outcome === 'damaged' ? quantity : 0,
    missingQty: 0,
  }));

/** The units of `lines`, by where they went. */
export const totalsOf = (lines: readonly ReturnLine[]): ReturnTotals => ({
  restock: lines.reduce((sum, { restockQty }) => sum + restockQty, 0),
  damaged: lines.reduce((sum, { damagedQty }) => sum + damagedQty, 0),
  missing: lines.reduce((sum, { missingQty }) => sum + missingQty, 0),
});
