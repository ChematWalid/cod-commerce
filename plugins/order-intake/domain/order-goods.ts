import { type PackedUnits, splitTotal } from '@cod/shared';
import { type CodOrderEditItem, type CodOrderItemComponentRow, editItemOf, type ReadModelScope } from './rows';

export interface PackedProduct {
  readonly productId: string;
  readonly listPrice: number;
}

export type PackedProducts = ReadonlyMap<string, PackedProduct>;

export interface GoodsLine {
  readonly itemId: string;
  readonly quantity: number;
  readonly totalPrice: number;
  readonly contents: readonly PackedUnits[] | null;
}

export interface OrderGoods {
  readonly scope: ReadModelScope;
  readonly orderId: string;
  readonly lines: readonly GoodsLine[];
}

export type NewCodOrderItemComponent = Omit<CodOrderItemComponentRow, 'id'>;

export const packedVariantIdsOf = ({ lines }: OrderGoods): readonly string[] => [
  ...new Set(lines.flatMap(({ contents }) => (contents ?? []).map(({ variantId }) => variantId))),
];

export function componentsOf(
  { scope: { businessId, storeId }, lines }: OrderGoods,
  productOf: (variantId: string) => PackedProduct,
): readonly NewCodOrderItemComponent[] {
  return lines.flatMap(({ itemId, quantity, totalPrice, contents }) => {
    const packed = (contents ?? []).map((units) => ({ ...productOf(units.variantId), ...units }));
    const shares = splitTotal(
      totalPrice,
      packed.map((units) => units.listPrice * units.quantity),
    );
    return packed.map((units, index) => ({
      businessId,
      storeId,
      itemId,
      productId: units.productId,
      variantId: units.variantId,
      quantity: units.quantity * quantity,
      listPrice: units.listPrice,
      shareTotal: shares[index] ?? 0,
    }));
  });
}

interface RecordedLine {
  readonly quantity: number;
  readonly components: readonly PackedUnits[];
}

export const contentsOf = ({ quantity, components }: RecordedLine): readonly PackedUnits[] | null =>
  components.length === 0
    ? null
    : components.map((packed) => ({ variantId: packed.variantId, quantity: packed.quantity / quantity }));

export type CodOrderStoredItem = CodOrderEditItem & Pick<GoodsLine, 'contents'>;

export const storedItemOf = (item: CodOrderEditItem & RecordedLine): CodOrderStoredItem => ({
  ...editItemOf(item),
  contents: contentsOf(item),
});
