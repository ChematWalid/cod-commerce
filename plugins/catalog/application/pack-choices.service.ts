import { DISPLAY_NAME_SEPARATOR, type StorefrontPack } from '@cod/shared';
import { toCoreId } from '../domain/core-id';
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

function packChoicesOf(positions: readonly PackPosition[], products: readonly PackedProduct[]): StorefrontPack {
  const named = positions.map((position) => namedPositionOf(position, products));
  return { positions: named.every(({ choices }) => choices.length > 0) ? named : [] };
}

/** Names what may be put in each asked pack variant now; never a price or a stock count. */
export class PackChoicesService {
  constructor(private readonly ports: PackChoicesPorts) {}

  async ofVariants(
    ctx: OperationContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, StorefrontPack>> {
    const packs = await this.ports.options.of(ctx, scope, variantIds);
    const productIds = [...packs.values()].flat().map(({ productId }) => toCoreId(productId));
    const products = await this.ports.products.packedProducts(ctx, productIds);
    return new Map([...packs].map(([variantId, positions]) => [variantId, packChoicesOf(positions, products)]));
  }
}
