import type { AgreedLine, QuoteAddonInput } from '@cod/shared';
import type { AddonPricing } from '../domain/cart';
import { AGREED_PRICE_SOURCE } from '../domain/constants';
import { type CoreId, toCoreId } from '../domain/core-id';
import { lowestAgreedOf } from '../domain/kept-lines';
import type { SnapshotRequest } from '../domain/ports/pricing-snapshot-source.port';
import type { ResolvedUnitPrice } from '../domain/ports/unit-price-resolver.port';

export type UnitPrices = ReadonlyMap<string, ResolvedUnitPrice>;

type KeptCart = Pick<SnapshotRequest, 'lines' | 'held'>;

const agreedPriceOf = ({ variantId, productId, agreedPrice }: AgreedLine): ResolvedUnitPrice => ({
  variantId: toCoreId(variantId),
  productId: toCoreId(productId),
  unitPrice: agreedPrice,
  originalPrice: agreedPrice,
  source: AGREED_PRICE_SOURCE,
});

export function withAgreedPrices(today: UnitPrices, { lines, held }: KeptCart): UnitPrices {
  const agreed = lowestAgreedOf(held);
  const added = lines.flatMap(({ variantId }) => {
    const line = today.has(variantId) ? undefined : agreed.get(variantId);
    return line === undefined ? [] : [[variantId, agreedPriceOf(line)] as const];
  });
  return new Map([...today, ...added]);
}

export function unsoldIdsOf(today: UnitPrices, live: ReadonlySet<string>, { lines, held }: KeptCart): string[] {
  const inCart = new Set(lines.map(({ variantId }) => variantId));
  const kept = [...held.own, ...held.merged].filter(({ variantId }) => inCart.has(variantId));
  const packed = kept.flatMap(({ contents }) => contents ?? []);
  return [
    ...new Set([
      ...kept.filter(({ variantId }) => !today.has(variantId)).map(({ variantId }) => variantId),
      ...packed.filter(({ variantId }) => !live.has(variantId)).map(({ variantId }) => variantId),
    ]),
  ];
}

export type AddonPrice = Omit<AddonPricing, 'collectionIds'> & { readonly productId: CoreId };

export function addonPriceOf(
  { offerId, variantId }: QuoteAddonInput,
  today: UnitPrices,
  { addons }: SnapshotRequest['held'],
): AddonPrice | null {
  const price = today.get(variantId);
  if (price !== undefined) return { productId: price.productId, originalPrice: price.unitPrice };
  const held = addons.find((addon) => addon.offerId === offerId && addon.variantId === variantId);
  if (held === undefined) return null;
  const { productId, agreedPrice } = held;
  return { productId: toCoreId(productId), originalPrice: agreedPrice, agreedUnitPrice: agreedPrice };
}
