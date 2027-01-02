import type { SkuHolder, StockProducts, StockVariant } from '../../domain/ports/stock-desk.port';

interface ProductsGiven {
  readonly variants: ReadonlyMap<string, StockVariant>;
  readonly removed: ReadonlySet<string>;
  readonly packs: ReadonlyMap<string, readonly string[]>;
  readonly onLock: (productId: string) => void;
}

const holderOf = (variants: ReadonlyMap<string, StockVariant>, sku: string): SkuHolder => {
  const [first, ...others] = [...variants.values()].filter((variant) => variant.sku === sku);
  if (first === undefined) return { kind: 'none' };
  return others.length > 0 ? { kind: 'several' } : { kind: 'one', variantId: first.variantId };
};

export const productsAmong = ({ variants, removed, packs, onLock }: ProductsGiven): StockProducts => ({
  variantsOf: (_caller, ids) =>
    Promise.resolve(new Map([...variants].filter(([id]) => ids.includes(id) && !removed.has(id)))),
  keptVariantsOf: (_caller, ids) =>
    Promise.resolve(
      new Map(
        [...variants]
          .filter(([id]) => ids.includes(id))
          .map(([id, variant]) => [id, { ...variant, isRemoved: removed.has(id) }]),
      ),
    ),
  ofSkus: (_caller, skus) => Promise.resolve(new Map(skus.map((sku) => [sku, holderOf(variants, sku)]))),
  productsInPack: (_caller, packId) =>
    Promise.resolve((packs.get(packId) ?? []).map((productId) => ({ productId, name: `P${productId}` }))),
  lockIfThere: (_caller, productId) => {
    onLock(productId);
    return Promise.resolve();
  },
});
