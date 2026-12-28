import { INT_COLUMN_MAX } from '@cod/shared';
import { comparableText } from '../domain/comparable-text';
import { toCoreId } from '../domain/core-id';
import { InvalidCatalogInputError } from '../domain/errors';
import type { PackOptionPosition, PackVariantOptions } from '../domain/pack-options';
import type { ProductRecord } from '../domain/product';

export interface PackPositionValues {
  readonly productId: string;
  readonly quantity: number;
  readonly variantId: string | null;
}

export interface PackOptionValues {
  readonly packValue: string | null;
  readonly positions: readonly PackPositionValues[];
}

const isPackable = (quantity: number): boolean =>
  Number.isSafeInteger(quantity) && quantity > 0 && quantity <= INT_COLUMN_MAX;

function positionOf({ productId, quantity, variantId }: PackPositionValues): PackOptionPosition {
  if (!isPackable(quantity)) throw new InvalidCatalogInputError();
  return { productId: toCoreId(productId), quantity, variantId: variantId === null ? null : toCoreId(variantId) };
}

const sizeKeyOf = (value: string | null | undefined): string | null =>
  value === null || value === undefined ? null : comparableText(value);

export function packVariantOptionsOf(
  pack: Pick<ProductRecord, 'variants'>,
  options: readonly PackOptionValues[],
): readonly PackVariantOptions[] {
  const variantIdOf = new Map(pack.variants.map((variant) => [sizeKeyOf(variant.optionValues[0]), variant.id]));
  return options.map(({ packValue, positions }) => {
    const packVariantId = variantIdOf.get(sizeKeyOf(packValue));
    if (packVariantId === undefined) throw new InvalidCatalogInputError();
    return { packVariantId, positions: positions.map(positionOf) };
  });
}
