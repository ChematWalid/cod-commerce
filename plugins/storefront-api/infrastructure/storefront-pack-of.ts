import type { PackedProduct, PackPosition } from '@cod/plugin-catalog';
import type { StorefrontPack } from '@cod/shared';
import { CHOICE_LABEL_SEPARATOR } from '../domain/constants';

type StorefrontPackPosition = StorefrontPack['positions'][number];

function positionOf(
  { position, productId, quantity, choices }: PackPosition,
  products: ReadonlyMap<string, PackedProduct>,
): StorefrontPackPosition {
  const product = products.get(productId);
  const allowed = new Set(choices.map(({ variantId }) => variantId));
  const variants = product?.variants.filter(({ id }) => allowed.has(id)) ?? [];
  return {
    position,
    productName: product?.title ?? '',
    quantity,
    choices: variants.map((variant) => ({
      variantId: variant.id,
      label: variant.optionValues.join(CHOICE_LABEL_SEPARATOR),
      imagePath: variant.featuredAssetPreview,
      soldOut: variant.soldOut,
      orderable: variant.orderable,
    })),
  };
}

export function storefrontPackOf(
  positions: readonly PackPosition[],
  products: ReadonlyMap<string, PackedProduct>,
): StorefrontPack {
  const shown = positions.map((position) => positionOf(position, products));
  return { positions: shown.every(({ choices }) => choices.length > 0) ? shown : [] };
}
