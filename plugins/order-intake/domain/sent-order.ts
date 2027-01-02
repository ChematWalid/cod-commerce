import type { PackedUnits, SentOrder, SentOrderItem, SentPackedUnits } from '@cod/shared';
import type { QuotedLine } from './order-build';
import { type CodOrderStoredItem, type GoodsLine, type RecordedContents, recordedProductsByPack } from './order-goods';
import { editItemOf } from './rows';

type PackedOnOrder = Pick<CodOrderStoredItem, 'variantId' | 'contents'>;

export function sentItemsOf(
  items: readonly CodOrderStoredItem[],
  recorded: readonly RecordedContents[],
): readonly SentOrderItem[] {
  const productsOf = recordedProductsByPack(recorded);
  const packedOf = (item: PackedOnOrder): readonly SentPackedUnits[] | null =>
    item.contents?.map(({ variantId, quantity }) => {
      const product = productsOf(item)?.get(variantId);
      if (product === undefined) throw new Error(`The order keeps no product for packed variant ${variantId}`);
      return { variantId, quantity, productId: product.productId, listPrice: product.listPrice };
    }) ?? null;
  return items.map((item) => ({ ...editItemOf(item), contents: packedOf(item) }));
}

export const sentVariantIdsOf = ({ items }: Pick<SentOrder, 'items'>): readonly string[] =>
  items.flatMap(({ variantId, contents }) => [variantId, ...(contents ?? []).map((packed) => packed.variantId)]);

export const sentUnitsOf = ({ items }: Pick<SentOrder, 'items'>): readonly PackedUnits[] =>
  items.flatMap(({ variantId, quantity, contents }) => [
    { variantId, quantity },
    ...(contents ?? []).map((packed) => ({ variantId: packed.variantId, quantity: packed.quantity * quantity })),
  ]);

export const quotedLineOf = (item: SentOrderItem): QuotedLine => ({
  variantId: item.variantId,
  quantity: item.quantity,
  unitPrice: item.unitPrice,
  ...(item.giftOfferId === null ? {} : { giftOfferId: item.giftOfferId }),
  ...(item.addonOfferId === null
    ? {}
    : { addon: { offerId: item.addonOfferId, parentVariantId: item.parentVariantId } }),
});

export const goodsLineOf = (item: SentOrderItem & { readonly id: string }): GoodsLine => ({
  itemId: item.id,
  variantId: item.variantId,
  quantity: item.quantity,
  totalPrice: item.totalPrice,
  contents: item.contents,
});

export const recordedPackOf = ({ variantId, contents }: SentOrderItem): readonly RecordedContents[] =>
  contents === null
    ? []
    : [{ variantId, contents, products: new Map(contents.map((packed) => [packed.variantId, packed])) }];
