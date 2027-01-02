import type { SkuHolder, StockProducts, StockVariant } from '../../domain/ports/stock-desk.port';

interface ProductsGiven {
  readonly variants: ReadonlyMap<string, StockVariant>;
  readonly packs: ReadonlyMap<string, readonly string[]>;
  readonly onLock: (productId: string) => void;
}

const holderOf = (variants: ReadonlyMap<string, StockVariant>, sku: string): SkuHolder => {
  const [first, ...others] = [...variants.values()].filter((variant) => variant.sku === sku);
  if (first === undefined) return { kind: 'none' };
  return others.length > 0 ? { kind: 'several' } : { kind: 'one', variantId: first.variantId };
};

export const productsAmong = ({ variants, packs, onLock }: ProductsGiven): StockProducts => ({
  variantsOf: (_caller, ids) =>
    Promise.resolve(new Map([...variants].filter(([variantId]) => ids.includes(variantId)))),
  ofSkus: (_caller, skus) => Promise.resolve(new Map(skus.map((sku) => [sku, holderOf(variants, sku)]))),
  productsInPack: (_caller, packId) =>
    Promise.resolve((packs.get(packId) ?? []).map((productId) => ({ productId, name: `P${productId}` }))),
  lockIfThere: (_caller, productId) => {
    onLock(productId);
    return Promise.resolve();
  },
});
