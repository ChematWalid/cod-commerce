import { byCoreId, type PackedUnits, unitsPerVariant } from '@cod/shared';

export const stockLinesOf = (components: readonly PackedUnits[]): readonly PackedUnits[] =>
  [...unitsPerVariant(components)]
    .map(([variantId, quantity]) => ({ variantId, quantity }))
    .sort((left, right) => byCoreId(left.variantId, right.variantId));
