import type { AgreedAddon, AgreedGoods, AgreedLine } from '@cod/shared';
import { type EditItem, storedCartOf } from './cart';

type KnownItem = EditItem & { readonly productId: string };

const isKnown = (item: EditItem): item is KnownItem => item.productId !== null;

const listPriceOf = ({ originalUnitPrice, unitPrice }: EditItem): number => originalUnitPrice ?? unitPrice;

function agreedLinesOf(items: readonly EditItem[]): AgreedLine[] {
  const known = items.filter((item) => item.addonOfferId === null).filter(isKnown);
  return storedCartOf(known).lines.flatMap((line) => {
    const sold = known.filter(({ variantId }) => variantId === line.variantId);
    const [first] = sold;
    if (first === undefined) return [];
    return [{ ...line, productId: first.productId, agreedPrice: Math.max(...sold.map(listPriceOf)) }];
  });
}

const agreedAddonsOf = (items: readonly EditItem[]): AgreedAddon[] =>
  items
    .filter(isKnown)
    .flatMap(({ addonOfferId, variantId, productId, unitPrice }) =>
      addonOfferId === null ? [] : [{ offerId: addonOfferId, variantId, productId, agreedPrice: unitPrice }],
    );

export const agreedGoodsOf = (own: readonly EditItem[], merged: readonly EditItem[]): AgreedGoods => ({
  own: agreedLinesOf(own),
  merged: agreedLinesOf(merged),
  addons: agreedAddonsOf(own),
});
