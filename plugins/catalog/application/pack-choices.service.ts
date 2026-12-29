import { DISPLAY_NAME_SEPARATOR, type StorefrontPack } from '@cod/shared';
import { toCoreId } from '../domain/core-id';
import { ProductNotFoundError } from '../domain/errors';
import type { PackPosition } from '../domain/pack-positions';
import type { OperationContext } from '../domain/ports/operation-context';
import type { PackOptionsPort } from '../domain/ports/pack-options.port';
import type { StoreScope } from '../domain/store-scope';
import type { CatalogReadService, PackedProduct } from './catalog-read.service';

type NamedPosition = StorefrontPack['positions'][number];

export interface PackChoicesPorts {
  readonly options: PackOptionsPort;
  readonly products: Pick<CatalogReadService, 'packedProducts'>;
}

function namedPositionOf(
  { position, productId, quantity, choices }: PackPosition,
  products: readonly PackedProduct[],
): NamedPosition {
  const product = products.find(({ id }) => String(id) === productId);
  const allowed = new Set(choices.map(({ variantId }) => variantId));
  const variants = product?.variants.filter(({ id }) => allowed.has(id)) ?? [];
  return {
    position,
    productName: product?.title ?? '',
    quantity,
    choices: variants.map(({ id, optionValues, featuredAssetPreview, soldOut, orderable }) => ({
      variantId: id,
      label: optionValues.join(DISPLAY_NAME_SEPARATOR),
      imagePath: featuredAssetPreview,
      soldOut,
      orderable,
    })),
  };
}

/** What may be put in a pack, as a buyer or staff may see it: named choices, never a price or a stock count. */
export function packChoicesOf(positions: readonly PackPosition[], products: readonly PackedProduct[]): StorefrontPack {
  const named = positions.map((position) => namedPositionOf(position, products));
  return { positions: named.every(({ choices }) => choices.length > 0) ? named : [] };
}

export class PackChoicesService {
  constructor(private readonly ports: PackChoicesPorts) {}

  async ofVariant(ctx: OperationContext, scope: StoreScope, variantId: string): Promise<StorefrontPack> {
    const positions = (await this.ports.options.of(ctx, scope, [variantId])).get(variantId);
    if (positions === undefined) throw new ProductNotFoundError();
    const productIds = positions.map(({ productId }) => toCoreId(productId));
    return packChoicesOf(positions, await this.ports.products.packedProducts(ctx, productIds));
  }
}
