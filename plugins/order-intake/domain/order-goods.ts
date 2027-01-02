import { cartLineKeyOf, type PackedUnits, type PaidItem, splitTotal } from '@cod/shared';
import { type RefusedUnits, refusedUnitsOf } from './order-units';
import { type CodOrderEditItem, type CodOrderItemComponentRow, editItemOf, type ReadModelScope } from './rows';

export interface PackedProduct {
  readonly productId: string;
  readonly listPrice: number;
}

export type PackedProducts = ReadonlyMap<string, PackedProduct>;

export interface GoodsLine {
  readonly itemId: string;
  readonly variantId: string;
  readonly quantity: number;
  readonly totalPrice: number;
  readonly contents: readonly PackedUnits[] | null;
}

export interface RecordedContents {
  readonly variantId: string;
  readonly contents: readonly PackedUnits[];
  readonly products: PackedProducts;
}

export interface OrderGoods {
  readonly scope: ReadModelScope;
  readonly orderId: string;
  readonly lines: readonly GoodsLine[];
  readonly recorded: readonly RecordedContents[];
}

export type NewCodOrderItemComponent = Omit<CodOrderItemComponentRow, 'id'>;

const packKeyOf = ({ variantId, contents }: Pick<GoodsLine, 'variantId' | 'contents'>): string =>
  cartLineKeyOf({ variantId, contents });

export function recordedProductsByPack(
  recorded: readonly RecordedContents[],
): (pack: Pick<GoodsLine, 'variantId' | 'contents'>) => PackedProducts | undefined {
  const productsOf = new Map(recorded.map((pack) => [packKeyOf(pack), pack.products]));
  return (pack) => productsOf.get(packKeyOf(pack));
}

export function newVariantIdsOf(goods: OrderGoods): readonly string[] {
  const recordedOf = recordedProductsByPack(goods.recorded);
  const added = goods.lines.filter((line) => recordedOf(line) === undefined);
  return [...new Set(added.flatMap(({ contents }) => (contents ?? []).map(({ variantId }) => variantId)))];
}

export function componentsOf(
  goods: OrderGoods,
  productOf: (variantId: string) => PackedProduct,
): readonly NewCodOrderItemComponent[] {
  const { businessId, storeId } = goods.scope;
  const recordedOf = recordedProductsByPack(goods.recorded);
  return goods.lines.flatMap((line) => {
    const { itemId, quantity, totalPrice, contents } = line;
    const products = recordedOf(line);
    const packed = (contents ?? []).map((units) => ({
      ...(products?.get(units.variantId) ?? productOf(units.variantId)),
      ...units,
    }));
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

interface RecordedPack extends RecordedLine {
  readonly variantId: string;
  readonly components: readonly (PackedUnits & PackedProduct)[];
}

export const recordedContentsOf = (items: readonly RecordedPack[]): readonly RecordedContents[] =>
  items.flatMap((item) => {
    const contents = contentsOf(item);
    if (contents === null) return [];
    const products = new Map(
      item.components.map(({ variantId, productId, listPrice }) => [variantId, { productId, listPrice }]),
    );
    return [{ variantId: item.variantId, contents, products }];
  });

type StoredComponent = Pick<CodOrderItemComponentRow, 'variantId' | 'productId' | 'quantity' | 'shareTotal'>;

type Accepted = Pick<PaidItem, 'acceptedQuantity'>;

/** The name of the variant when the line was written; absent on a line from before names were kept. */
export interface Named {
  readonly variantName?: string | null;
}

export interface CodOrderStoredItem extends CodOrderEditItem, Pick<GoodsLine, 'contents'>, RefusedUnits, Named {
  readonly packed: readonly (StoredComponent & RefusedUnits & Named)[];
}

const nameKeptOf = ({ variantName }: Named): Named => (typeof variantName === 'string' ? { variantName } : {});

type StoredLine = CodOrderEditItem &
  Accepted &
  Named & { readonly components: readonly (StoredComponent & Accepted & Named)[] };

export const storedItemOf = (item: StoredLine): CodOrderStoredItem => ({
  ...editItemOf(item),
  ...refusedUnitsOf(item),
  ...nameKeptOf(item),
  contents: contentsOf(item),
  packed: item.components.map((packed) => ({
    variantId: packed.variantId,
    productId: packed.productId,
    shareTotal: packed.shareTotal,
    quantity: packed.quantity / item.quantity,
    ...refusedUnitsOf(packed),
    ...nameKeptOf(packed),
  })),
});
